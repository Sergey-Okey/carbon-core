import { readFileSync, mkdtempSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const source = readFileSync(new URL('../deploy/backup-db.sh', import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const extract = name => {
  const match = source.match(new RegExp('^' + name + '\\(\\) \\{\\n[\\s\\S]*?^\\}', 'm'))
  assert.ok(match, name)
  return match[0]
}

test('backup protects new files and checks complete local archive without executing SQL', () => {
  assert.ok(source.indexOf('umask 077') < source.indexOf('>"$DUMP"'))
  assert.ok(source.indexOf('umask 077') < source.indexOf('>"$GLOBALS"'))
  const check = extract('verify_dump')
  assert.match(check, /"\$PG_RESTORE" --list "\$DUMP"/)
  assert.match(check, /"\$PG_RESTORE" --exit-on-error --file=\/dev\/null "\$DUMP"/)
  assert.doesNotMatch(check, /--dbname|-d\b/)
  assert.ok(check.indexOf('--file=/dev/null') < check.indexOf('DUMP_OK=1'))
  assert.match(source, /verify_dump \|\| exit 1/)
})

test('incomplete backup or failed configured off-site upload cannot prune old copies', () => {
  assert.match(extract('can_rotate'), /"\$DUMP_OK" -eq 1 && "\$GLOBALS_OK" -eq 1 && "\$RC" -eq 0/)
  assert.match(source, /if can_rotate; then[\s\S]*prune_by_size "\$BACKUP_MAX_TOTAL_MB"\nelse\n {2}warn /)
  assert.match(source, /if \[\[ -n "\$BACKUP_UPLOAD_CMD" && "\$GLOBALS_OK" -eq 1 \]\]; then/)
  assert.doesNotMatch(source, /log "[^"\n]*\$BACKUP_UPLOAD_CMD"/)
})

// The production wrapper requires root. On Unix CI execute only its real
// extracted verification/predicate functions with an in-process fake pg_restore
// and throwaway files; never run the root backup script or connect to a DB.
// Windows still runs all portable source-contract tests above.
if (process.platform !== 'win32') {
  test('fake archive decoder: TOC success is not enough, failed decoding removes only current fixture', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cof-backup-fixture-'))
    try {
      const current = join(dir, 'current.dump')
      const previous = join(dir, 'previous.dump')
      writeFileSync(previous, 'previous verified fixture')
      for (const [mode, expected] of [['valid', true], ['bad-toc', false], ['bad-data', false]]) {
        writeFileSync(current, 'fixture')
        const script = [
          'set -euo pipefail', 'DUMP=$1', 'MODE=$2', 'DUMP_OK=0', 'PG_RESTORE=restore_fixture',
          'log() { :; }', 'fail() { :; }',
          'restore_fixture() {',
          '  if [[ "$#" == 2 && "$1" == --list && "$2" == "$DUMP" ]]; then [[ "$MODE" != bad-toc ]];',
          '  elif [[ "$#" == 3 && "$1" == --exit-on-error && "$2" == --file=/dev/null && "$3" == "$DUMP" ]]; then [[ "$MODE" != bad-data ]];',
          '  else return 99; fi',
          '}', extract('verify_dump'),
          'if verify_dump; then [[ "$DUMP_OK" == 1 ]]; else [[ "$DUMP_OK" == 0 ]]; exit 3; fi',
        ].join('\n')
        const run = spawnSync('bash', ['-s', '--', current, mode], { input: script, encoding: 'utf8' })
        assert.equal(run.status, expected ? 0 : 3, run.stderr)
        assert.equal(existsSync(current), expected)
        assert.equal(readFileSync(previous, 'utf8'), 'previous verified fixture')
      }
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  test('the actual rotation predicate rejects incomplete or failed-upload fixtures', () => {
    const script = 'set -euo pipefail\n' + extract('can_rotate') +
      '\nDUMP_OK=$1 GLOBALS_OK=$2 RC=$3\nif can_rotate; then exit 0; else exit 3; fi'
    for (const [dump, globals, rc, expected] of [[1,1,0,0], [1,0,1,3], [0,1,1,3], [1,1,2,3], [0,0,0,3]]) {
      const run = spawnSync('bash', ['-s', '--', String(dump), String(globals), String(rc)], { input: script })
      assert.equal(run.status, expected)
    }
  })
}
