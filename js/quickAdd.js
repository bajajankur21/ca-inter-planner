// The round + button on phones: one tap to capture a task, a doubt or a mistake from anywhere, using the usual forms.
import { openModal, closeModal, onAction, todayKey } from './util.js';
import { openTaskForm } from './tasks.js';
import { openDoubtForm, openMistakeForm } from './pages/doubts.js';

const CHOICES = {
  task: () => openTaskForm({ date: todayKey() }),
  doubt: () => openDoubtForm(),
  mistake: () => openMistakeForm(),
};

/** Close the chooser (focus goes back to the + button), then open the real form. */
function choose(kind) {
  closeModal();
  CHOICES[kind]();
  return false; // the chooser's own submit must not close the form that just opened
}

onAction('quick-add', () => openModal('Quick add', `<div class="stack quick-add">
    <button type="button" class="btn" data-act="quick-pick" data-k="doubt">Capture a doubt</button>
    <button type="button" class="btn" data-act="quick-pick" data-k="mistake">Log a mistake</button></div>`,
() => choose('task'), { submitLabel: 'Add a task' }));
onAction('quick-pick', (el) => choose(el.dataset.k));
