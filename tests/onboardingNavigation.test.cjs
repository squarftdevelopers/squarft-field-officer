const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createSlice } = require('@reduxjs/toolkit');
const parser = require('@babel/parser');
const root = path.resolve(__dirname, '../..');
for (const [app, screen] of [['squarft-field-officer', 'app/onboarding/project-form.jsx'], ['squarft-project-panel', 'app/(tabs)/add-project.jsx']]) {
  const source = fs.readFileSync(path.join(root, app, screen), 'utf8');
  test(`${app}: form parses and step history survives backward navigation and resets`, () => {
    parser.parse(source, { sourceType: 'module', plugins: ['jsx'] });
    const sliceSource = fs.readFileSync(path.join(root, app, 'store/slices/projectSlice.js'), 'utf8');
    const context = { createSlice };
    vm.runInNewContext(sliceSource.replace(/^import .*;\n/, '').replace(/export const \{[\s\S]*$/, 'globalThis.slice = projectSlice;'), context);
    const { reducer, actions } = context.slice;
    let state = reducer(undefined, { type: 'init' });
    state = reducer(state, actions.setStep(4));
    state = reducer(state, actions.setStep(2));
    assert.equal(state.currentStep, 2);
    assert.equal(state.furthestStep, 4);
    state = reducer(state, actions.setStep(4));
    assert.equal(state.currentStep, 4);
    state = reducer(state, actions.resetForm());
    assert.equal(state.furthestStep, 1);
  });
  test(`${app}: focused device back decrements, blocks while saving, and cleans up`, () => {
    const start = source.indexOf('    useFocusEffect(useCallback(() => {\n        const subscription = BackHandler');
    const end = source.indexOf('\n    }, [currentStep, dispatch, isSubmitting]));', start);
    const hook = source.slice(start, end + '\n    }, [currentStep, dispatch, isSubmitting]));'.length);
    assert.ok(start >= 0);
    for (const [currentStep, isSubmitting, consumed, expected] of [[4, false, true, 3], [1, false, false, null], [4, true, true, null]]) {
      let handler, cleanup, removed = false;
      const dispatched = [];
      vm.runInNewContext(hook, {
        currentStep, isSubmitting, dispatch: action => dispatched.push(action), setStep: step => step,
        setStep1Errors() {}, Keyboard: { dismiss() {} },
        useCallback: callback => callback, useFocusEffect: callback => { cleanup = callback(); },
        BackHandler: { addEventListener: (name, callback) => { handler = callback; return { remove() { removed = true; } }; } },
      });
      assert.equal(handler(), consumed);
      assert.equal(dispatched[0] ?? null, expected);
      cleanup();
      assert.equal(removed, true);
    }
  });
}
