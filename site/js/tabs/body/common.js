// Helpers used by more than one body section.

// A sentence can stand in the text twice, in elements named '…-yes' for a clear link and '…-no' for none.
// Shows the one that holds. `el` sits beside them.
export function showCase(el, clear) {
  el.parentElement.querySelectorAll(':scope > [class$="-yes"], :scope > [class$="-no"]').forEach((version) => {
    version.hidden = version.className.endsWith('-yes') !== clear;
  });
}
