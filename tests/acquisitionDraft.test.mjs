import assert from 'node:assert/strict';
import test from 'node:test';
import { createAcquisitionDraft } from '../services/acquisitionDraft.js';
function memory() {
    const values = new Map();
    return { values, getItem: async key => values.get(key) || null, setItem: async (key, value) => { values.set(key, value); }, multiRemove: async keys => keys.forEach(key => values.delete(key)) };
}
test('recovers a single character and unfinished selections before debounced save', async () => {
    const storage = memory();
    const draft = createAcquisitionDraft(storage, 'officer-1');
    await draft.save({ form: { projectName: 'Old' }, currentStep: 0 });
    const latest = { form: { projectName: 'A', mobile: '9' }, currentStep: 2, subType: 'unfinished', otpState: { builder: { code: '1' } } };
    await draft.save(latest, true);
    assert.deepEqual(await createAcquisitionDraft(storage, 'officer-1').load(), latest);
    assert.equal(await createAcquisitionDraft(storage, 'officer-2').load(), null);
});
test('pending writes cannot resurrect a submitted draft', async () => {
    const storage = memory();
    const draft = createAcquisitionDraft(storage, 'officer');
    const pending = draft.save({ form: { projectName: 'A' } }, true);
    const cleared = draft.clear();
    await draft.save({ form: { projectName: 'stale' } });
    await Promise.all([pending, cleared]);
    assert.equal(await draft.load(), null);
});
test('corrupt recovery falls back to the committed draft', async () => {
    const storage = memory();
    const draft = createAcquisitionDraft(storage, 'officer');
    await draft.save({ form: { projectName: 'Saved' } });
    storage.values.set('officer:recovery', '{broken');
    assert.equal((await draft.load()).form.projectName, 'Saved');
});
test('a failed write does not block later saves', async () => {
    const storage = memory();
    const original = storage.setItem;
    let errors = 0;
    storage.setItem = async () => { throw new Error('disk failure'); };
    const draft = createAcquisitionDraft(storage, 'officer', () => errors++);
    await draft.save({ form: {} }, true);
    storage.setItem = original;
    await draft.save({ form: { projectName: 'Recovered' } }, true);
    assert.equal(errors, 1);
    assert.equal((await draft.load()).form.projectName, 'Recovered');
});
