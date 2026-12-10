import { describe, expect, it } from 'vitest';
import {
  applyPlainTasksTabCompletion,
  archiveCompletedTasks,
  createNewTaskAtLine,
  expandDatesInText,
  filterTodoLinesByTags,
  getTodoDocumentStats,
  parseTodoDocument,
  resolveRelativeDate,
  SECTION_SEPARATOR,
  toggleTaskCancelled,
  toggleTaskDone,
} from '../src/shared/plaintasks.js';

describe('PlainTasks engine', () => {
  const fixedNow = new Date(2026, 11, 7, 14, 30); // 2026-12-07 14:30 (Monday)

  it('parses nested projects, task states, tags, priority, due dates, and URLs', () => {
    const doc = [
      'Launch:',
      '  ☐ Fix critical crash @critical @due(2026-12-05) https://example.com/issue/1',
      '  Backend:',
      '    ☐ Write API docs @high @today @due(2026-12-07)',
      '    ✔ Setup SQLite schema @done(2026-12-06 09:00)',
      '    ✘ Legacy XML sync @cancelled(2026-12-06 11:00)',
      '    Just a regular note line',
    ].join('\n');

    const lines = parseTodoDocument(doc, fixedNow);
    expect(lines[0].kind).toBe('project');
    expect(lines[0].text).toBe('Launch');

    expect(lines[1].kind).toBe('task');
    expect(lines[1].status).toBe('pending');
    expect(lines[1].priority).toBe('critical');
    expect(lines[1].dueDate).toBe('2026-12-05');
    expect(lines[1].isOverdue).toBe(true);
    expect(lines[1].urls).toEqual(['https://example.com/issue/1']);
    expect(lines[1].projectPath).toEqual(['Launch']);

    expect(lines[3].projectPath).toEqual(['Launch', 'Backend']);
    expect(lines[3].isDueToday).toBe(true);
    expect(lines[3].isToday).toBe(true);
    expect(lines[3].priority).toBe('high');

    expect(lines[4].status).toBe('done');
    expect(lines[5].status).toBe('cancelled');
    expect(lines[6].kind).toBe('note');
  });

  it('expands PlainTasks relative due-date shorthand accurately', () => {
    expect(resolveRelativeDate('+3', fixedNow)).toBe('2026-12-10');
    expect(resolveRelativeDate('+2w', fixedNow)).toBe('2026-12-21');
    expect(resolveRelativeDate('+1m', fixedNow)).toBe('2027-01-07');
    expect(resolveRelativeDate('today', fixedNow)).toBe('2026-12-07');
    expect(resolveRelativeDate('tomorrow', fixedNow)).toBe('2026-12-08');
    expect(resolveRelativeDate('15', fixedNow)).toBe('2026-12-15');
    expect(resolveRelativeDate('5', fixedNow)).toBe('2027-01-05'); // 5th already passed -> next month
    expect(resolveRelativeDate('friday', fixedNow)).toBe('2026-12-11');

    const text = '  ☐ Ship release @due(+3) @started(today)\n  ✔ Old @done(2026-12-01 08:00)';
    const expanded = expandDatesInText(text, fixedNow);
    expect(expanded).toContain('@due(2026-12-10)');
    expect(expanded).toContain('@started(2026-12-07)');
    expect(expanded).toContain('@done(2026-12-01 08:00)');
  });

  it('toggles done and cancelled with timestamps cleanly', () => {
    const start = 'Work:\n  ☐ Build parser @high';
    const done = toggleTaskDone(start, 1, { autoTimestamp: true, now: fixedNow });
    expect(done).toBe('Work:\n  ✔ Build parser @high @done(2026-12-07 14:30)');

    const undone = toggleTaskDone(done, 1, { autoTimestamp: true, now: fixedNow });
    expect(undone).toBe('Work:\n  ☐ Build parser @high');

    const cancelled = toggleTaskCancelled(done, 1, { autoTimestamp: true, now: fixedNow });
    expect(cancelled).toBe('Work:\n  ✘ Build parser @high @cancelled(2026-12-07 14:30)');

    const uncancelled = toggleTaskCancelled(cancelled, 1, { autoTimestamp: true, now: fixedNow });
    expect(uncancelled).toBe('Work:\n  ☐ Build parser @high');
  });

  it('creates new tasks contextually on project, task, note, and blank lines', () => {
    // On project line -> indents below
    const r1 = createNewTaskAtLine('Project:', 0);
    expect(r1.content).toBe('Project:\n  ☐ ');
    expect(r1.targetLine).toBe(1);

    // On task line -> inserts sibling task below
    const r2 = createNewTaskAtLine('Project:\n  ☐ First', 1);
    expect(r2.content).toBe('Project:\n  ☐ First\n  ☐ ');
    expect(r2.targetLine).toBe(2);

    // On plain note -> converts to task
    const r3 = createNewTaskAtLine('  Buy coffee', 0);
    expect(r3.content).toBe('  ☐ Buy coffee');
  });

  it('archives done & cancelled tasks into Archive: with @project breadcrumbs', () => {
    const doc = [
      'App:',
      '  UI:',
      '    ☐ Keep open',
      '    ✔ Finish sidebar @done(2026-12-07 10:00)',
      '      Sub-note about sidebar',
      '    ✘ Drop IE11 @cancelled(2026-12-07 11:00)',
    ].join('\n');

    const res = archiveCompletedTasks(doc);
    expect(res.archivedCount).toBe(2);
    expect(res.content).toContain('☐ Keep open');
    expect(res.content).toContain('Archive:');
    expect(res.content).toContain('✔ Finish sidebar @done(2026-12-07 10:00) @project(App / UI)');
    expect(res.content).toContain('    Sub-note about sidebar');
    expect(res.content).toContain('✘ Drop IE11 @cancelled(2026-12-07 11:00) @project(App / UI)');

    // Second archive when nothing left should be a no-op
    const res2 = archiveCompletedTasks(res.content);
    expect(res2.archivedCount).toBe(0);
  });

  it('computes project ranges, completion stats, and tag filtering masks', () => {
    const doc = [
      'Alpha:',
      '  ☐ Task A @backend',
      '  ✔ Task B @frontend',
      'Beta:',
      '  ☐ Task C @backend',
    ].join('\n');

    const stats = getTodoDocumentStats(doc, fixedNow);
    expect(stats.total).toBe(3);
    expect(stats.pending).toBe(2);
    expect(stats.done).toBe(1);
    expect(stats.projects).toHaveLength(2);
    expect(stats.projects[0]).toMatchObject({ name: 'Alpha', total: 2, done: 1, pending: 1 });
    expect(stats.projects[1]).toMatchObject({ name: 'Beta', total: 1, done: 0, pending: 1 });

    const parsed = parseTodoDocument(doc, fixedNow);
    const mask = filterTodoLinesByTags(parsed, ['frontend']);
    // Alpha header + Task B visible; Task A, Beta, Task C hidden
    expect(mask).toEqual([true, false, true, false, false]);
  });

  it('supports all PlainTasks Tab completion rules and two-step timestamp filling', () => {
    // Priority & today tags
    const tRes = applyPlainTasksTabCompletion('  ☐ Ship it t', 13, fixedNow);
    expect(tRes).toEqual({ content: '  ☐ Ship it @today', caret: 18 });

    const cRes = applyPlainTasksTabCompletion('  ☐ Fix bug c', 13, fixedNow);
    expect(cRes).toEqual({ content: '  ☐ Fix bug @critical', caret: 21 });

    const hRes = applyPlainTasksTabCompletion('  ☐ Review h', 12, fixedNow);
    expect(hRes).toEqual({ content: '  ☐ Review @high', caret: 16 });

    const lRes = applyPlainTasksTabCompletion('  ☐ Polish l', 12, fixedNow);
    expect(lRes).toEqual({ content: '  ☐ Polish @low', caret: 15 });

    // Does NOT trigger mid-word (e.g. 'cat')
    expect(applyPlainTasksTabCompletion('  ☐ Feed cat', 12, fixedNow)).toBeNull();

    // Section separator
    const sepRes = applyPlainTasksTabCompletion('  --', 4, fixedNow);
    expect(sepRes).toEqual({ content: `  ${SECTION_SEPARATOR}`, caret: 2 + SECTION_SEPARATOR.length });

    // d + Tab -> @due(|), then Tab again -> @due(2026-12-07)|
    const d1 = applyPlainTasksTabCompletion('  ☐ Release d', 13, fixedNow)!;
    expect(d1).toEqual({ content: '  ☐ Release @due()', caret: 17 });
    const d2 = applyPlainTasksTabCompletion(d1.content, d1.caret, fixedNow)!;
    expect(d2).toEqual({ content: '  ☐ Release @due(2026-12-07)', caret: 28 });

    // d + Tab, type +3, Tab -> @due(2026-12-10)|
    const dRel = applyPlainTasksTabCompletion('  ☐ Release @due(+3)', 19, fixedNow)!;
    expect(dRel).toEqual({ content: '  ☐ Release @due(2026-12-10)', caret: 28 });

    // s, cr, tg two-step Tab timestamps & est
    const s1 = applyPlainTasksTabCompletion('  ☐ Work s', 10, fixedNow)!;
    expect(s1).toEqual({ content: '  ☐ Work @started()', caret: 18 });
    const s2 = applyPlainTasksTabCompletion(s1.content, s1.caret, fixedNow)!;
    expect(s2).toEqual({ content: '  ☐ Work @started(2026-12-07 14:30)', caret: 35 });

    const cr1 = applyPlainTasksTabCompletion('  ☐ Work cr', 11, fixedNow)!;
    expect(cr1).toEqual({ content: '  ☐ Work @created()', caret: 18 });
    const cr2 = applyPlainTasksTabCompletion(cr1.content, cr1.caret, fixedNow)!;
    expect(cr2).toEqual({ content: '  ☐ Work @created(2026-12-07 14:30)', caret: 35 });

    const tg1 = applyPlainTasksTabCompletion('  ☐ Work tg', 11, fixedNow)!;
    expect(tg1).toEqual({ content: '  ☐ Work @toggle()', caret: 17 });
    const tg2 = applyPlainTasksTabCompletion(tg1.content, tg1.caret, fixedNow)!;
    expect(tg2).toEqual({ content: '  ☐ Work @toggle(2026-12-07 14:30)', caret: 34 });

    const est1 = applyPlainTasksTabCompletion('  ☐ Work est', 12, fixedNow)!;
    expect(est1).toEqual({ content: '  ☐ Work @est()', caret: 14 });
  });

  it('computes @lasted and @wasted durations from @started and @toggle tags', () => {
    const startedDoc = 'Work:\n  ☐ Build feature @started(2026-12-07 12:00)';
    const done = toggleTaskDone(startedDoc, 1, { autoTimestamp: true, now: fixedNow });
    expect(done).toBe(
      'Work:\n  ✔ Build feature @started(2026-12-07 12:00) @done(2026-12-07 14:30) @lasted(2h30m)'
    );

    // With pause (13:00) and resume (14:00) -> 1h + 30m = 1h30m
    const toggledDoc =
      'Work:\n  ☐ Build feature @started(2026-12-07 12:00) @toggle(2026-12-07 13:00) @toggle(2026-12-07 14:00)';
    const doneWithToggle = toggleTaskDone(toggledDoc, 1, { autoTimestamp: true, now: fixedNow });
    expect(doneWithToggle).toContain('@lasted(1h30m)');

    const cancelled = toggleTaskCancelled(startedDoc, 1, { autoTimestamp: true, now: fixedNow });
    expect(cancelled).toBe(
      'Work:\n  ✘ Build feature @started(2026-12-07 12:00) @cancelled(2026-12-07 14:30) @wasted(2h30m)'
    );

    // Toggling back to pending strips @lasted / @wasted
    const reset = toggleTaskDone(done, 1, { autoTimestamp: true, now: fixedNow });
    expect(reset).toBe('Work:\n  ☐ Build feature @started(2026-12-07 12:00)');
  });
});
