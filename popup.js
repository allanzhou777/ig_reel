const defaults = { rateStep: 0.25, seekStep: 5 };

chrome.storage.local.get(defaults, (data) => {
  document.getElementById('rateStep').value = data.rateStep;
  document.getElementById('seekStep').value = data.seekStep;
});

document.getElementById('save').addEventListener('click', () => {
  const rateStep = parseFloat(document.getElementById('rateStep').value);
  const seekStep = parseInt(document.getElementById('seekStep').value, 10);
  if (isNaN(rateStep) || isNaN(seekStep)) return;
  chrome.storage.local.set({ rateStep, seekStep }, () => {
    const status = document.getElementById('status');
    status.textContent = 'Saved!';
    setTimeout(() => (status.textContent = ''), 1500);
  });
});
