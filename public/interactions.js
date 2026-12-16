document.querySelectorAll('nav button').forEach(button => {
  button.onclick = () => document.querySelectorAll('nav button').forEach(item => {
    item.setAttribute('aria-pressed', String(item === button));
  });
});
const save = document.querySelector('.photo button');
if (save) save.onclick = () => save.setAttribute('aria-pressed', String(save.getAttribute('aria-pressed') !== 'true'));
const details = document.querySelector('[aria-controls="amenities"]');
if (details) details.onclick = () => {
  const amenities = document.getElementById('amenities');
  amenities.hidden = !amenities.hidden;
  details.setAttribute('aria-expanded', String(!amenities.hidden));
};
const form = document.querySelector('form');
if (form) {
  const confirmation = form.querySelector('output');
  const clearConfirmation = () => { confirmation.hidden = true; };
  form.addEventListener('input', clearConfirmation);
  form.addEventListener('invalid', clearConfirmation, true);
  form.onsubmit = event => {
    event.preventDefault();
    confirmation.hidden = false;
  };
}
