# PostgreSQL для cof-board: журналирование и доступ

Зачем: в `pg_hba.conf` лежали три строки `cof cof ... md5`, которые невозможно
достичь — выше стоят общие правила `scram-sha-256`, а правила читаются сверху вниз,
первое совпадение выигрывает. Строки создавали ложное впечатление, что роль `cof`
ходит по md5. Заодно включаем аудит подключений и медленных запросов: без него
не видно ни кто подключается, ни что тормозит.

## Как запустить

Нужен root. Каталог кластера скрипт находит сам (`pg_lsclusters`, иначе
`/etc/postgresql/*/*`), версия PostgreSQL нигде не захардкожена.

```bash
sudo bash deploy/postgres/harden-postgres.sh
```

Если на сервере несколько кластеров, скрипт остановится и попросит указать нужный:

```bash
sudo COF_PG_CLUSTER_DIR=/etc/postgresql/16/main bash deploy/postgres/harden-postgres.sh
```

Что скрипт делает:

1. Кладёт `postgresql.conf` и `pg_hba.conf` в `/root/cof-pg-backup-<таймстамп>/`
   (там же `ROLLBACK.txt` с готовыми командами отката).
2. Удаляет из `pg_hba.conf` ровно три мёртвые строки `cof cof ... md5` — и только
   если выше действительно есть `local all all peer` и общие `scram-sha-256`.
   Нет общих правил — не удаляет ничего и выходит с ошибкой.
3. Дописывает в конец `postgresql.conf` блок `# >>> cof-managed logging >>>`:
   `log_connections`, `log_disconnections`, `log_line_prefix` с `%h`,
   `log_statement = 'ddl'`, `log_min_duration_statement = 1000`. Повторный запуск
   перезаписывает блок, а не дублирует.
4. Применяет `reload` (SIGHUP), без `restart`.
5. Проверяет, что параметры применились, что в `pg_hba_file_rules` нет строк с
   ошибками и что `/api/health` видит базу. Если что-то не так — откатывает оба
   конфига из бэкапа, делает reload и выходит с кодом 1.

Скрипт идемпотентен и не ходит в интернет: только локальные `psql`, `systemctl`,
`curl` на `127.0.0.1`.

## Как откатить

Быстро, из бэкапа (путь печатает сам скрипт в конце):

```bash
sudo cp -a /root/cof-pg-backup-<таймстамп>/postgresql.conf /etc/postgresql/16/main/postgresql.conf
sudo cp -a /root/cof-pg-backup-<таймстамп>/pg_hba.conf /etc/postgresql/16/main/pg_hba.conf
sudo pg_ctlcluster 16 main reload     # только reload, не restart
sudo -u postgres psql -c "show log_connections"
curl -fsS http://127.0.0.1:3000/api/health
```

Каталог кластера подставь свой — скрипт печатает его в отчёте.

## Как посмотреть журнал подключений

```bash
# подключения и отключения (log_connections / log_disconnections, с хостом из %h)
sudo journalctl -u postgresql -n 100 --no-pager | grep -i 'connection authorized'
# имя юнита зависит от кластера: если postgresql не отдаёт строк, смотри
# journalctl -u postgresql@16-main (точное имя скрипт печатает в отчёте)
sudo grep -i 'connection authorized' /var/log/postgresql/postgresql-16-main.log | tail -50

# структурные изменения (log_statement = 'ddl')
sudo grep -iE 'statement: (create|alter|drop)' /var/log/postgresql/postgresql-16-main.log | tail -50

# запросы дольше секунды (log_min_duration_statement = 1000)
sudo grep -i 'duration:' /var/log/postgresql/postgresql-16-main.log | tail -50
```

Имя юнита и файла лога зависят от версии и имени кластера — смотри то, что скрипт
напечатал в отчёте. Формат строки: `%m [%p] %h %q%u@%d` — время, PID, хост клиента,
пользователь, база.

## Что делать не надо

- **Не включать `log_statement = 'all'`.** Доска шлёт обновления курсора примерно
  каждые 32 мс плюс поллинг каждые 250–750 мс. На 2 ГБ RAM и ограниченном диске лог
  распухнет за сутки. Структурные изменения видно и на `'ddl'`.
- **Не рестартовать кластер** (`systemctl restart postgresql`, `pg_ctlcluster ... restart`).
  Restart рвёт живые соединения приложения и подвешивает доску. Для этих параметров
  достаточно `reload`.
- **Не удалять общие правила выше** (`local all all peer`,
  `host all all 127.0.0.1/32 scram-sha-256`, `host all all ::1/128 scram-sha-256`).
  Именно они пускают приложение; мёртвые строки `cof cof ... md5` удаляются только
  потому, что эти общие правила уже стоят выше.
- **Не править блок `# >>> cof-managed logging >>>` руками** — скрипт перезапишет
  его при следующем запуске. Свои значения держи выше блока или в
  `postgresql.conf` отдельным файлом в `conf.d`.
- **Не менять `pg_hba.conf` ради «ужесточения»** без проверки: роль `cof` ходит по
  TCP на loopback, и первое совпадение правил решает всё.
