export const cofGlyphs = [
  ['0111110', '1111111', '1100011', '1100000', '1100000', '1100000', '1100011', '1111111', '0111110'],
  ['0111110', '1111111', '1100011', '1100011', '1100011', '1100011', '1100011', '1111111', '0111110'],
  ['1111111', '1111111', '1100000', '1100000', '1111110', '1111110', '1100000', '1100000', '1100000'],
]

const glyphRows = cofGlyphs.flatMap(glyph => glyph.map(row => Number.parseInt(row, 2)))

export const cofWaveShader = `#version 300 es
precision highp float;
uniform mediump vec2 u_resolution;
uniform float u_time;
uniform vec4 u_ink;
uniform vec3 u_ripple;
uniform float u_showMark;
out vec4 fragColor;

const int letters[27] = int[27](${glyphRows.join(',')});
const float bayer[16] = float[16](
  0., 8., 2., 10.,
  12., 4., 14., 6.,
  3., 11., 1., 9.,
  15., 7., 13., 5.
);

float crest(float x, float phase) {
  return 0.26 * cos(phase) + 0.13 * sin(x * 5.2 - phase * 2.0) + 0.20 * x;
}

float cof(vec2 grid) {
  ivec2 c = ivec2(floor(grid * 0.5 + vec2(12.5, 4.5)));
  if (c.x < 0 || c.x >= 25 || c.y < 0 || c.y >= 9) return 0.0;
  int column = c.x % 9;
  if (column >= 7) return 0.0;
  int row = letters[(c.x / 9) * 9 + (8 - c.y)];
  return float((row >> (6 - column)) & 1);
}

void main() {
  float side = max(1.0, min(u_resolution.x, u_resolution.y));
  float cell = max(3.0, floor(side / 78.0));
  vec2 grid = (gl_FragCoord.xy - 0.5 * u_resolution) / cell;
  vec2 id = floor(grid);
  vec2 q = (id + 0.5) * cell / side;
  float phase = 6.2831853 * fract(u_time / 15.0);

  float bend = crest(q.x, phase);
  float distanceToCrest = abs(q.y - bend);
  // A continuous surface of overlapping folds, not a strip around the crest.
  vec2 pointer = (u_ripple.xy - 0.5) * u_resolution / side;
  vec2 delta = q - pointer;
  float slope = 0.20 + 0.676 * cos(pointer.x * 5.2 - phase * 2.0);
  vec2 tangent = normalize(vec2(1.0, slope));
  vec2 normal = vec2(-tangent.y, tangent.x);
  float alongWave = dot(delta, tangent);
  float acrossWave = dot(delta, normal);
  float r = length(vec2(alongWave * 0.68, acrossWave * 1.65));
  float nearPointer = u_ripple.z * (1.0 - smoothstep(0.03, 0.31, r));
  float ripples = nearPointer * cos(acrossWave * 42.0 + alongWave * 7.0 - phase * 5.0);
  float flow = 10.0 * (q.y - bend) + 1.6 * sin(q.x * 4.2 + q.y * 2.4 - phase * 2.0)
    + ripples * 1.35;
  float fold = 0.5 + 0.5 * cos(flow);
  float swell = 0.5 + 0.5 * sin(q.x * 3.2 - q.y * 4.0 + phase);
  float grain = 0.5 + 0.5 * cos(flow * 2.0 - q.x * 2.8 + phase);
  float energy = 0.12 + fold * (0.20 + 0.37 * swell) + 0.13 * grain
    + nearPointer * 0.14;

  // The crest controls letter visibility on the same grid as the wave.
  float nearCenter = 1.0 - smoothstep(0.04, 0.22, abs(crest(0.0, phase)));
  float reveal = nearCenter * (1.0 - smoothstep(0.06, 0.24, distanceToCrest));
  float mark = cof(id + 0.5) * reveal;
  mark *= u_showMark;
  vec2 tile = mod(id, 4.0);
  float threshold = (bayer[int(tile.y) * 4 + int(tile.x)] + 0.5) / 16.0;
  float on = smoothstep(threshold - 0.095, threshold + 0.095, clamp(energy + mark * 0.60, 0.0, 1.0));
  // The logo and the wave use the same fixed-size pixels.
  const float halfSize = 0.35;
  float radius = halfSize * 0.78;
  vec2 cornerDistance = abs(fract(grid) - 0.5) - (halfSize - radius);
  float pixelDistance = length(max(cornerDistance, vec2(0.0)))
    + min(max(cornerDistance.x, cornerDistance.y), 0.0) - radius;
  float edgeSoftness = max(0.02, 0.48 / cell);
  float square = 1.0 - smoothstep(-edgeSoftness, edgeSoftness, pixelDistance);
  float alpha = u_ink.a * on * square
    * clamp(0.11 + energy * 0.46 + mark * 0.65, 0.0, 1.0);
  fragColor = vec4(u_ink.rgb * alpha, alpha);
}
`
