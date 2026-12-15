import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

const context = {};
runInNewContext(await readFile(new URL('../protected/scoring.js', import.meta.url), 'utf8'), context);
const scoring = context.SoSScoring;
const html = await readFile(new URL('../protected/scoring.html', import.meta.url), 'utf8');

test('all document presets match the independent reference table with gating', () => {
  const reference = [...html.matchAll(/data-reference-score="([\d.]+)"/g)].map(match => match[1]);
  assert.equal(reference.length, 7);
  assert.equal(scoring.scenarios.length, reference.length);
  scoring.scenarios.forEach((scenario, index) => {
    const result = scoring.scoreTrajectory(scenario.spans, scoring.truth, true);
    assert.equal(result.score.toFixed(1), reference[index]);
    assert.equal(result.score.toFixed(1), scenario.expected.toFixed(1));
  });
});
test('inclusive step IoU, set semantics, unverifiable cause and gate switch', () => {
  const span = scoring.truth[0];
  assert.equal(scoring.stepIoU(span, {...span, start_step: 9}), 5 / 6);
  assert.equal(scoring.stepIoU({start_step:1,end_step:3}, {start_step:3,end_step:5}), 1 / 5);
  assert.equal(scoring.setF1(['x', 'x'], ['x']), 1);
  assert.equal(scoring.setF1(['x', 'y'], ['y', 'z']), .5);
  assert.equal(scoring.setF1([], ['x']), 0);
  assert.equal(scoring.pairQuality(span, span).cause, 1);
  assert.equal(scoring.pairQuality({...span, root_causes:['C04']}, span).cause, 0);
  const misplaced = scoring.scenarios[5].spans;
  assert.equal(scoring.scoreTrajectory(misplaced, scoring.truth, true).score.toFixed(1), scoring.scenarios[5].expected.toFixed(1));
  assert(scoring.scoreTrajectory(misplaced, scoring.truth, false).score > scoring.scenarios[5].expected);
});
test('all detection branches, single-span reduction and duplicate prediction penalty', () => {
  const span = scoring.truth[0];
  assert.equal(scoring.scoreTrajectory([], []).score, 100);
  assert.equal(scoring.scoreTrajectory([span], []).score, 0);
  assert.equal(scoring.scoreTrajectory([], [span]).score, 0);
  assert.equal(scoring.scoreTrajectory([span], [span]).spans, scoring.pairQuality(span, span).quality);
  const duplicate = scoring.scoreTrajectory([span, span], [span]);
  assert.equal(duplicate.pairs.length, 1);
  assert.equal(duplicate.spans, 2 / 3);
});
test('Hungarian assignment beats greedy and agrees with exhaustive rectangular oracles', () => {
  assert.equal(scoring.maximumMatching([[.9,.8],[.85,.1]]).sum, 1.65);
  function brute(matrix, row = 0, used = new Set()) {
    if (row === matrix.length) return 0;
    let best = brute(matrix, row + 1, used);
    for (let column = 0; column < matrix[0].length; column++) {
      if (used.has(column)) continue;
      const next = new Set(used); next.add(column);
      best = Math.max(best, matrix[row][column] + brute(matrix, row + 1, next));
    }
    return best;
  }
  let seed = 173;
  for (let rows = 1; rows <= 4; rows++) for (let columns = 1; columns <= 4; columns++) {
    const matrix = Array.from({length:rows}, () => Array.from({length:columns}, () => {seed = (seed * 1664525 + 1013904223) >>> 0; return (seed % 101) / 100;}));
    const result = scoring.maximumMatching(matrix);
    assert(Math.abs(result.sum - brute(matrix)) < 1e-10);
    assert.equal(new Set(result.pairs.map(pair => pair.prediction)).size, result.pairs.length);
    assert.equal(new Set(result.pairs.map(pair => pair.truth)).size, result.pairs.length);
  }
});
test('dataset slider defaults and limits agree with displayed source model table', () => {
  const rows = html.match(/class="document-table scoring-table model-reference">([\s\S]*?)<\/table>/)[1];
  const reference = [...rows.matchAll(/<tr><th scope="row">[\s\S]*?<\/th><td>([\d.]+)<\/td><td>([\d.]+)<\/td><td>([\d.]+)<\/td>/g)];
  assert.equal(reference.length, scoring.models.length);
  const initial = scoring.datasetProjection(.25);
  reference.forEach((row, index) => {
    assert.equal(scoring.models[index].normal, Number(row[1]));
    assert.equal(scoring.models[index].trapped, Number(row[2]));
    assert.equal(initial.totals[index].toFixed(1), row[3]);
  });
  assert.equal(initial.gap, Number((Number(reference[3][3]) - Number(reference[2][3])).toFixed(1)));
  scoring.models.forEach((model, index) => {
    assert.equal(scoring.datasetProjection(0).totals[index], model.trapped);
    assert.equal(scoring.datasetProjection(.5).totals[index], (model.normal + model.trapped) / 2);
  });
});
