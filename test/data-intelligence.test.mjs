import assert from 'node:assert/strict';
import test from 'node:test';
import { loadIntelligence } from '../data-intelligence.mjs';

const sum = values => values.reduce((total, value) => total + value, 0);
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10);

test('independent studies report internally consistent held-out metrics and confusion matrices', async () => {
  const { models } = await loadIntelligence();
  assert.deepEqual(models.studies.map(study => study.target), ['Diabetes_012', 'stroke']);
  for (const study of models.studies) {
    assert.equal(sum(study.classCounts), study.rows);
    assert.equal(sum(study.trainCounts) + sum(study.holdoutCounts), study.rows);
    assert.deepEqual(study.models.map(model => model.name), [
      'Logistic regression', 'Random forest', 'Majority baseline',
    ]);
    for (const model of study.models) {
      const { confusionMatrix } = model;
      assert.equal(confusionMatrix.length, study.labels.length);
      for (const row of confusionMatrix) assert.equal(row.length, study.labels.length);
      assert.deepEqual(confusionMatrix.map(sum), study.holdoutCounts);
      const correct = sum(confusionMatrix.map((row, index) => row[index]));
      close(model.accuracy, correct / sum(study.holdoutCounts));
      assert.ok(model.rocAuc >= 0 && model.rocAuc <= 1);
      const classF1 = model.perClass.map((result, index) => {
        const predicted = sum(confusionMatrix.map(row => row[index]));
        const observed = study.holdoutCounts[index];
        const truePositives = confusionMatrix[index][index];
        assert.equal(result.support, observed);
        close(result.precision, predicted ? truePositives / predicted : 0);
        close(result.recall, truePositives / observed);
        close(result.f1, 2 * truePositives / (predicted + observed));
        return result.f1;
      });
      close(model.f1, study.labels.length === 2 ? classF1[1] : sum(classF1) / classF1.length);
      if (model.name !== 'Majority baseline') {
        assert.deepEqual(model.importance.map(item => item.feature).sort(), [...study.features].sort());
      }
    }
  }
});
