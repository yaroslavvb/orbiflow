// The field for an orbifold symbol. A symbol opens its surface as soon as the last
// letter is typed. Until then it may be on the way to a longer one, so only Enter or a
// rest of the hand tells what is wrong with it.
import { typeset } from '../names.js';
import { el } from './elements.js';

export function symbolForm({ state, change }, { dismiss, error }, ...keys) {
  let offered;
  let doubt;
  let late;
  const field = el('input#symbol.grow', {
    ariaLabel: 'Orbifold signature',
    title: 'Cones 2–99 or i, mirrors s or *, handles o, crosscaps x, funnels f, a dot last for a rosette',
    placeholder: '23i, s642, oo',
    enterKeyHint: 'go',
    autocapitalize: 'none',
    autocomplete: 'off',
    spellcheck: false,
    maxLength: 40,
    live() {
      if (document.activeElement !== field) field.value = typeset(state.scene.sig);
    },
    // Select the symbol that stands there, to make room for a new one. Backspace edits
    // it all the same.
    onfocus() {
      dismiss();
      field.select();
      offered = true;
    },
    onpointerdown: () => (offered = false),
    onmouseup: (event) => offered && event.preventDefault(), // Safari would let it go
    onkeydown({ key }) {
      if (offered && key === 'Backspace') field.setSelectionRange(40, 40);
      offered = false;
    },
    // A surface can hold the page up. Letters that came meanwhile go first, and only the name
    // that they make opens.
    oninput() {
      clearTimeout(late);
      late = setTimeout(typed, 50);
    },
    onblur: settle,
  });

  const complain = () => error(field.validationMessage);
  function fault(message) {
    clearTimeout(doubt);
    field.setCustomValidity(message);
    if (message) doubt = setTimeout(complain, 1000);
  }
  function typed() {
    late = clearTimeout(late);
    try {
      change({ sig: field.value.trim() });
      fault('');
    } catch ({ message }) {
      fault(message);
    }
  }
  function settle() {
    if (late) typed();
    fault('');
    error('');
    field.value = typeset(state.scene.sig);
    field.blur();
  }
  function onsubmit(event) {
    event.preventDefault();
    if (late) typed();
    if (field.validity.valid) settle();
    else complain();
  }
  const form = el('form.signature.row.grow', { onsubmit, noValidate: true }, field, ...keys);
  return { form, settle };
}
