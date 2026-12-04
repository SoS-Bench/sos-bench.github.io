const milestones = Array.from(document.querySelectorAll('.milestone'));
const toggleAll = document.querySelector('.toggle-all');

function updateToggleLabel() {
  toggleAll.textContent = milestones.every(milestone => milestone.open) ? '收起全部' : '展开全部';
}

function openLinkedMilestone() {
  const milestone = milestones.find(entry => '#' + entry.id === location.hash);
  if (milestone) milestone.open = true;
}

toggleAll.addEventListener('click', () => {
  const open = milestones.some(milestone => !milestone.open);
  milestones.forEach(milestone => { milestone.open = open; });
  updateToggleLabel();
});

milestones.forEach(milestone => milestone.addEventListener('toggle', updateToggleLabel));
document.querySelectorAll('.phase-row a').forEach(link => {
  const milestone = document.getElementById(link.hash.slice(1));
  link.addEventListener('click', () => { milestone.open = true; });
});
window.addEventListener('hashchange', openLinkedMilestone);
openLinkedMilestone();
updateToggleLabel();
toggleAll.hidden = false;
