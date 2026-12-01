import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

const base = process.env.TEST_BASE_URL;
const testPassword = 'taskflow-test-' + randomUUID();

async function request(path, { status = 200, method = 'GET', body, cookie, origin, range } = {}) {
  const headers = new Headers();
  if (cookie) headers.set('Cookie', cookie);
  if (origin) headers.set('Origin', origin);
  if (range) headers.set('Range', range);
  if (body && !(body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(body);
  }
  const response = await fetch(new URL('/api' + path, base), { method, headers, body });
  assert.equal(response.status, status, method + ' ' + path + ' ' + await response.clone().text());
  return response;
}

async function json(path, options) {
  return (await request(path, options)).json();
}

async function signup(label, suffix) {
  const email = label + '-' + suffix + '@example.test';
  const response = await request('/auth/register', { method: 'POST', status: 201, body: { name: label, email, password: testPassword } });
  const session = response.headers.get('set-cookie');
  assert.match(session, /HttpOnly/i);
  assert.match(session, /SameSite=Strict/i);
  return { cookie: session.split(';')[0], user: await response.json() };
}

test('project members collaborate on durable tasks and authorized files', { skip: !base && 'Set TEST_BASE_URL to an isolated stack', timeout: 45000 }, async t => {
  const suffix = randomUUID();
  const roster = {};
  const content = 'TaskFlow attachment ' + suffix;
  let projectPath;
  let privatePath;
  let taskPath;
  let privateTaskPath;
  let task;
  let attachment;
  const snapshot = account => json('/workspace', { cookie: account.cookie });
  const patch = async (changes, account = roster.member) => {
    task = await json(taskPath, { method: 'PATCH', cookie: account.cookie, body: { version: task.version, ...changes } });
    return task;
  };

  await t.test('registration, session and origin protection', async () => {
    await request('/health');
    await request('/workspace', { status: 401 });
    assert.equal((await json('/auth/config')).allowSignup, true);
    roster.owner = await signup('owner', suffix);
    roster.member = await signup('member', suffix);
    roster.outsider = await signup('outsider', suffix);
    roster.manager = await signup('manager', suffix);
    roster.peer = await signup('peer', suffix);
    await request('/auth/register', { method: 'POST', status: 409,
      body: { name: 'duplicate', email: roster.owner.user.email, password: testPassword } });
    await request('/auth/login', { method: 'POST', status: 401, body: { email: roster.owner.user.email, password: 'wrong' } });
    const session = await request('/auth/login', { method: 'POST', body: { email: roster.owner.user.email, password: testPassword } });
    assert.equal((await session.json()).id, roster.owner.user.id);
    const temporary = session.headers.get('set-cookie').split(';')[0];
    await request('/auth/logout', { method: 'POST', status: 204, cookie: temporary });
    await request('/workspace', { status: 401, cookie: temporary });
    await request('/projects', { method: 'POST', status: 403, cookie: roster.owner.cookie, origin: 'https://example.test', body: { name: 'Denied' } });
  });

  await t.test('personal task templates persist and are visible only to their owner', async () => {
    const path = '/task-templates';
    const content = { title: 'Release checklist', description: 'Review release', priority: 'HIGH',
      tags: ['qa', 'QA'], checklist: [' Check attachments ', 'Approve release'] };
    const add = (account, body, status = 201) => json(path, { method: 'POST', cookie: account.cookie, body, status });
    await request(path, { status: 401 });
    const saved = await add(roster.owner, content);
    assert.deepEqual(saved, { ...content, id: saved.id, tags: ['QA'], checklist: ['Check attachments', 'Approve release'] });
    assert.deepEqual((await add(roster.owner, { ...content, title: ' release checklist ' }, 409)).error.code, 'TEMPLATE_EXISTS');
    await add(roster.owner, { ...content, dueDate: '2030-01-01' }, 400);
    assert.deepEqual(await json(path, { cookie: roster.member.cookie }), []);
    await request(path + '/' + saved.id, { method: 'DELETE', cookie: roster.member.cookie, status: 404 });
    const ownCopy = await add(roster.member, content);
    assert.notEqual(ownCopy.id, saved.id);
    assert.deepEqual(await json(path, { cookie: roster.owner.cookie }), [saved]);
    await request(path + '/' + saved.id, { method: 'DELETE', cookie: roster.owner.cookie, status: 204 });
    assert.deepEqual(await json(path, { cookie: roster.owner.cookie }), []);
    assert.deepEqual(await json(path, { cookie: roster.member.cookie }), [ownCopy]);
  });

  await t.test('owner controls membership and project visibility', async () => {
    const createProject = name => json('/projects', { method: 'POST', status: 201, cookie: roster.owner.cookie, body: { name, description: 'Kept description' } });
    const project = await createProject('Shared project');
    const privateProject = await createProject('Private project');
    projectPath = '/projects/' + project.id;
    privatePath = '/projects/' + privateProject.id;
    assert.equal(project.role, 'OWNER');
    assert.deepEqual((await snapshot(roster.member)).projects, []);
    assert.deepEqual((await snapshot(roster.outsider)).tasks, []);
    await request(projectPath + '/tasks', { method: 'POST', status: 404, cookie: roster.outsider.cookie, body: { title: 'Denied' } });
    await request(projectPath + '/members', { method: 'POST', status: 404, cookie: roster.owner.cookie, body: { email: 'unregistered@example.test' } });
    const member = await json(projectPath + '/members', { method: 'POST', status: 201, cookie: roster.owner.cookie, body: { email: roster.member.user.email.toUpperCase() } });
    assert.equal(member.id, roster.member.user.id);
    assert.equal(member.role, 'MEMBER');
    await request(projectPath + '/members', { method: 'POST', status: 403, cookie: roster.member.cookie, body: { email: roster.outsider.user.email } });
    const edited = await json(projectPath, { method: 'PATCH', cookie: roster.owner.cookie, body: { name: 'Edited project' } });
    assert.equal(edited.description, 'Kept description');
    assert.deepEqual((await snapshot(roster.member)).projects.map(item => item.id), [project.id]);
  });

  await t.test('tasks share edits, enforce assignees and preserve order and version', async () => {
    const create = body => json(projectPath + '/tasks', { method: 'POST', status: 201, cookie: roster.owner.cookie, body });
    task = await create({ title: 'Collaborative task', dueDate: '2028-02-29', tags: ['notes', 'NOTES'],
      checklist: [{ id: 'check-1', title: 'Review', isCompleted: false }], assigneeIds: [roster.member.user.id] });
    const sibling = await create({ title: 'Second task' });
    taskPath = projectPath + '/tasks/' + task.id;
    privateTaskPath = siblingPath();
    assert.equal(task.dueDate, '2028-02-29');
    assert.equal(task.plannedStartDate, null);
    assert.deepEqual(task.tags, ['NOTES']);
    assert.equal(task.status, 'TODO');
    await request(siblingPath(), { status: 200, method: 'PATCH', cookie: roster.owner.cookie, body: { version: sibling.version, beforeTaskId: task.id } });
    assert.deepEqual((await snapshot(roster.owner)).tasks.map(item => item.id), [sibling.id, task.id]);
    const visible = (await snapshot(roster.member)).tasks;
    assert.deepEqual(visible.map(item => item.id), [task.id]);
    assert.equal(visible[0].position, 0);
    assert.equal(visible[0].createdById, roster.owner.user.id);
    await request(privateTaskPath, { method: 'PATCH', status: 404, cookie: roster.member.cookie, body: { version: sibling.version, status: 'IN_PROGRESS' } });
    await request(taskPath, { method: 'PATCH', status: 409, cookie: roster.member.cookie, body: { version: task.version, beforeTaskId: sibling.id } });
    await request(taskPath, { method: 'PATCH', status: 400, cookie: roster.member.cookie, body: { version: task.version, assigneeIds: [roster.outsider.user.id] } });
    await patch({ description: 'Shared edit', assigneeIds: [roster.member.user.id] });
    assert.deepEqual(task.assigneeIds, [roster.member.user.id]);
    assert.equal((await snapshot(roster.owner)).tasks.find(item => item.id === task.id).description, 'Shared edit');
    const stale = await json(taskPath, { method: 'PATCH', status: 409, cookie: roster.owner.cookie, body: { version: 1, description: 'Stale' } });
    assert.equal(stale.error.code, 'VERSION_CONFLICT');
    await patch({ status: 'IN_PROGRESS' });
    assert.ok(task.startedAt);
    await patch({ checklist: task.checklist.map(item => ({ ...item, isCompleted: true })) });
    assert.equal(task.status, 'COMPLETED');
    assert.equal(task.progress, 100);
    assert.ok(task.completedAt);
    await patch({ status: 'IN_PROGRESS' });
    assert.equal(task.progress, 0);
    assert.equal(task.checklist[0].isCompleted, false);
    assert.equal(task.completedAt, null);
    assert.ok(task.lastCompletedAt);

    function siblingPath() { return projectPath + '/tasks/' + sibling.id; }
  });

  await t.test('project managers assign roles within the project without gaining all-task access', async () => {
    for (const account of [roster.manager, roster.peer]) {
      await json(projectPath + '/members', { method: 'POST', status: 201, cookie: roster.owner.cookie, body: { email: account.user.email } });
    }
    const rolePath = account => projectPath + '/members/' + account.user.id;
    const setRole = (actor, target, role, status = 200) => json(rolePath(target), {
      method: 'PATCH', cookie: actor.cookie, body: { role }, status,
    });
    assert.equal((await setRole(roster.member, roster.peer, 'MANAGER', 403)).error.code, 'MANAGER_REQUIRED');
    assert.equal((await setRole(roster.owner, roster.manager, 'MANAGER')).role, 'MANAGER');
    assert.equal((await snapshot(roster.manager)).projects.find(project => '/projects/' + project.id === projectPath).role, 'MANAGER');
    assert.equal((await setRole(roster.manager, roster.peer, 'MANAGER')).role, 'MANAGER');
    assert.equal((await setRole(roster.manager, roster.peer, 'MEMBER')).role, 'MEMBER');
    assert.equal((await setRole(roster.manager, roster.manager, 'MEMBER', 403)).error.code, 'ROLE_SELF_CHANGE');
    assert.equal((await setRole(roster.manager, roster.owner, 'MEMBER', 400)).error.code, 'OWNER_ROLE_IMMUTABLE');
    assert.equal((await setRole(roster.manager, roster.peer, 'OWNER', 400)).error.code, 'INVALID_INPUT');
    await setRole(roster.outsider, roster.peer, 'MANAGER', 404);
    await request(rolePath(roster.peer).replace(projectPath, privatePath), {
      method: 'PATCH', status: 404, cookie: roster.manager.cookie, body: { role: 'MANAGER' },
    });
    await request(projectPath, { method: 'PATCH', status: 403, cookie: roster.manager.cookie, body: { name: 'Denied' } });
    assert.deepEqual((await snapshot(roster.manager)).tasks, []);
    await request(privateTaskPath, { method: 'PATCH', status: 404, cookie: roster.manager.cookie, body: { version: 1, status: 'IN_PROGRESS' } });
  });

  await t.test('task creation and assignment grant visibility; inaccessible files and comments stay private', async () => {
    const create = (actor, body) => json(projectPath + '/tasks', { method: 'POST', cookie: actor.cookie, body, status: 201 });
    await request(projectPath + '/tasks', {
      method: 'POST', cookie: roster.member.cookie, status: 400,
      body: { title: 'Forged creator', createdById: roster.owner.user.id },
    });
    const created = await create(roster.member, { title: 'Member-created task', assigneeIds: [roster.peer.user.id] });
    const createdPath = projectPath + '/tasks/' + created.id;
    assert.equal(created.createdById, roster.member.user.id);
    assert.ok((await snapshot(roster.member)).tasks.some(item => item.id === created.id));
    assert.ok((await snapshot(roster.peer)).tasks.some(item => item.id === created.id));
    const changed = await json(createdPath, { method: 'PATCH', cookie: roster.owner.cookie, body: { version: created.version, status: 'IN_PROGRESS' } });
    assert.equal(changed.status, 'IN_PROGRESS');
    const form = new FormData();
    form.append('file', new Blob([content], { type: 'text/plain' }), 'owner-only.txt');
    const file = await json(privateTaskPath + '/attachments', { method: 'POST', cookie: roster.owner.cookie, status: 201, body: form });
    await request(privateTaskPath + '/comments', { method: 'POST', status: 201, cookie: roster.owner.cookie, body: { body: 'Owner-only comment' } });
    for (const actor of [roster.member, roster.peer, roster.manager]) {
      for (const child of ['comments', 'attachments', 'attachments/' + file.id + '/download', 'attachments/' + file.id + '/preview']) {
        await request(privateTaskPath + '/' + child, { status: 404, cookie: actor.cookie });
      }
      await request(privateTaskPath + '/comments', { method: 'POST', status: 404, cookie: actor.cookie, body: { body: 'Denied' } });
      await request(privateTaskPath + '/attachments', { method: 'POST', status: 404, cookie: actor.cookie, body: form });
    }

    await request(createdPath, { method: 'PATCH', cookie: roster.peer.cookie, status: 204, body: { version: changed.version, assigneeIds: [] } });
    assert.ok(!(await snapshot(roster.peer)).tasks.some(item => item.id === created.id));
    assert.ok((await snapshot(roster.member)).tasks.some(item => item.id === created.id));
    await request(createdPath + '/comments', { status: 404, cookie: roster.peer.cookie });
  });

  await t.test('task schedules use date-only values and validate partial updates', async () => {
    const invalid = await json(projectPath + '/tasks', {
      method: 'POST', status: 400, cookie: roster.owner.cookie,
      body: { title: 'Invalid schedule', plannedStartDate: '2028-03-01', dueDate: '2028-02-29' },
    });
    assert.equal(invalid.error.code, 'INVALID_SCHEDULE');
    await patch({ plannedStartDate: '2028-02-29' });
    assert.equal(task.plannedStartDate, task.dueDate);
    const earlier = await json(taskPath, {
      method: 'PATCH', status: 400, cookie: roster.owner.cookie,
      body: { version: task.version, dueDate: '2028-02-28' },
    });
    assert.equal(earlier.error.code, 'INVALID_SCHEDULE');
    const observed = (await snapshot(roster.owner)).tasks.find(item => item.id === task.id);
    assert.equal(observed.version, task.version);
    assert.equal(observed.plannedStartDate, '2028-02-29');
    assert.equal(observed.dueDate, '2028-02-29');
    await patch({ plannedStartDate: null, dueDate: '2028-02-28' });
    assert.equal(task.plannedStartDate, null);
    assert.equal(task.dueDate, '2028-02-28');
  });

  await t.test('task comments are scoped to members, paged and independent of task versions', async () => {
    const path = taskPath + '/comments';
    await request(path, { status: 401 });
    await request(path, { status: 404, cookie: roster.outsider.cookie });
    await request(path, { method: 'POST', status: 404, cookie: roster.outsider.cookie, body: { body: 'Denied' } });
    await request(path.replace(projectPath, privatePath), { status: 404, cookie: roster.owner.cookie });
    await request(path, { method: 'POST', status: 400, cookie: roster.owner.cookie, body: { body: '  ' } });
    const save = (body, account) => json(path, { method: 'POST', status: 201, cookie: account.cookie, body: { body } });
    const first = await save('  First note <b>  ', roster.member);
    assert.equal(first.authorId, roster.member.user.id);
    assert.equal(first.authorName, 'member');
    assert.equal(first.body, 'First note <b>');
    for (let index = 1; index <= 30; index += 1) await save('Comment ' + index, roster.owner);
    const recent = await json(path, { cookie: roster.member.cookie });
    assert.equal(recent.items.length, 30);
    assert.equal(recent.items[0].body, 'Comment 1');
    assert.equal(recent.items.at(-1).body, 'Comment 30');
    const older = await json(path + '?before=' + recent.nextBefore, { cookie: roster.member.cookie });
    assert.deepEqual(older.items.map(comment => comment.id), [first.id]);
    assert.equal(older.nextBefore, null);
    const observed = (await snapshot(roster.owner)).tasks.find(item => item.id === task.id);
    assert.equal(observed.commentCount, 31);
    assert.equal(observed.version, task.version);
    await patch({ isDeleted: true });
    await request(path, { cookie: roster.member.cookie });
    await request(path, { method: 'POST', status: 409, cookie: roster.member.cookie, body: { body: 'Archived' } });
    await patch({ isDeleted: false });
  });

  await t.test('notifications and task activity respect live visibility and capture real changes', async () => {
    const { owner, manager, peer, outsider } = roster;
    const managerRef = { id: manager.user.id, name: manager.user.name };
    const assignees = [manager.user.id, owner.user.id];
    const inbox = (account, query = '') => json('/notifications' + query, { cookie: account.cookie });
    const unread = async account => (await snapshot(account)).unreadNotifications;
    const mark = (account, id, status = 204) =>
      request('/notifications/' + id + '/read', { method: 'POST', cookie: account.cookie, status });
    const markAll = (account, status = 204) =>
      request('/notifications/read-all', { method: 'POST', cookie: account?.cookie, status });
    let target = await json(projectPath + '/tasks', {
      method: 'POST', cookie: owner.cookie, status: 201,
      body: { title: 'Notification target', assigneeIds: assignees, dueDate: '2028-03-15' },
    });
    const path = projectPath + '/tasks/' + target.id;
    const activity = (account, query = '') => json(path + '/activity' + query, { cookie: account.cookie });
    const update = async changes => {
      target = await json(path, { method: 'PATCH', cookie: owner.cookie, body: { version: target.version, ...changes } });
    };
    const comment = (body, status = 201, account = owner) =>
      json(path + '/comments', { method: 'POST', cookie: account.cookie, status, body });

    await request('/notifications', { status: 401 });
    await markAll(null, 401);
    await request('/notifications?unreadOnly=invalid', { status: 400, cookie: manager.cookie });
    await request(path + '/activity', { status: 401 });
    await request(path + '/activity', { status: 404, cookie: peer.cookie });
    await request(path + '/activity', { status: 404, cookie: outsider.cookie });
    await request(path.replace(projectPath, privatePath) + '/activity', { status: 404, cookie: owner.cookie });
    const [assignment] = (await inbox(manager)).items;
    assert.equal(assignment.kind, 'ASSIGNMENT');
    assert.equal(assignment.actorName, owner.user.name);
    assert.equal(assignment.taskId, target.id);
    assert.equal(assignment.taskTitle, target.title);
    assert.equal(assignment.readAt, null);
    assert.equal(assignment.reminderDueDate, null);
    assert.equal(await unread(manager), 1);
    assert.equal(await unread(owner), 0);
    await mark(owner, assignment.id, 404);
    await mark(manager, assignment.id);
    const [readAssignment] = (await inbox(manager)).items;
    assert.ok(readAssignment.readAt);
    await mark(manager, assignment.id);
    assert.equal((await inbox(manager)).items[0].readAt, readAssignment.readAt);
    assert.equal(await unread(manager), 0);
    assert.deepEqual((await inbox(manager, '?unreadOnly=true')).items, []);
    assert.deepEqual((await inbox(manager, '?unreadOnly=false')).items, [readAssignment]);

    const created = (await activity(manager)).items;
    assert.equal(created.length, 1);
    assert.equal(created[0].actorName, owner.user.name);
    assert.deepEqual(created[0].changes.dueDate, { from: null, to: '2028-03-15' });
    await update({ assigneeIds: [...assignees].reverse().map(id => id.toUpperCase()), dueDate: '2028-03-15' });
    assert.deepEqual((await activity(manager)).items, created);
    assert.equal((await inbox(manager)).items.length, 1);
    await update({ status: 'IN_PROGRESS', dueDate: '2028-03-20' });
    assert.deepEqual((await activity(manager)).items[0].changes, {
      status: { from: 'TODO', to: 'IN_PROGRESS' },
      dueDate: { from: '2028-03-15', to: '2028-03-20' },
    });
    const version = target.version;
    assert.deepEqual((await comment({ body: 'Plain text @manager' })).mentions, []);
    assert.deepEqual((await comment({ body: 'Please review', mentionedUserIds: [manager.user.id, manager.user.id] })).mentions, [managerRef]);
    assert.equal((await comment({ body: 'Denied', mentionedUserIds: [peer.user.id] }, 400)).error.code, 'INVALID_MENTION');
    assert.equal((await comment({ body: 'Denied', mentionedUserIds: [outsider.user.id] }, 400)).error.code, 'INVALID_MENTION');
    assert.equal((await comment({ body: 'Denied', mentionedUserIds: [owner.user.id] }, 400)).error.code, 'INVALID_MENTION');
    const noted = (await snapshot(owner)).tasks.find(item => item.id === target.id);
    assert.equal(noted.version, version);
    assert.equal(noted.commentCount, 2);
    const comments = await json(path + '/comments', { cookie: manager.cookie });
    assert.deepEqual(comments.items.at(-1).mentions, [managerRef]);
    const [mention] = (await inbox(manager)).items;
    assert.equal(mention.kind, 'MENTION');
    assert.equal(await unread(manager), 1);
    assert.deepEqual((await inbox(peer)).items, []);
    assert.deepEqual((await inbox(outsider)).items, []);

    await update({ isDeleted: true });
    assert.deepEqual((await activity(manager)).items[0].changes, { archived: { from: false, to: true } });
    await update({ isDeleted: false });
    assert.deepEqual((await activity(manager)).items[0].changes, { archived: { from: true, to: false } });
    for (let day = 1; day <= 31; day += 1) {
      await update({ dueDate: '2028-05-' + String(day).padStart(2, '0') });
      await comment({ body: 'Review ' + day, mentionedUserIds: [manager.user.id] });
    }
    const recentActivity = await activity(manager);
    const earlierActivity = await activity(manager, '?before=' + recentActivity.nextBefore);
    assert.equal(recentActivity.items.length, 30);
    assert.equal(earlierActivity.items.length, 5);
    assert.equal(earlierActivity.items[0].changes.dueDate.to, '2028-05-01');
    const recent = await inbox(manager);
    const older = await inbox(manager, '?before=' + recent.nextBefore);
    assert.equal(recent.items.length, 30);
    assert.equal(older.items.length, 3);
    assert.equal(older.items.at(-1).id, assignment.id);
    const unreadPage = await inbox(manager, '?unreadOnly=true');
    assert.equal(unreadPage.items.length, 30);
    assert.ok(unreadPage.items.every(item => item.readAt === null));
    await mark(manager, unreadPage.nextBefore);
    const earlierUnread = await inbox(manager, '?unreadOnly=true&before=' + unreadPage.nextBefore);
    assert.equal(earlierUnread.items.length, 2);
    assert.equal(earlierUnread.items.at(-1).id, mention.id);

    await update({ assigneeIds: [owner.user.id] });
    assert.deepEqual((await inbox(manager)).items, []);
    assert.equal(await unread(manager), 0);
    await mark(manager, mention.id, 404);
    await request(path + '/activity', { status: 404, cookie: manager.cookie });
    const removal = (await activity(owner)).items[0].changes.assignees;
    assert.ok(removal.from.some(member => member.id === manager.user.id));
    assert.ok(!removal.to.some(member => member.id === manager.user.id));

    await request(privatePath + '/members', {
      method: 'POST', status: 201, cookie: owner.cookie, body: { email: manager.user.email },
    });
    const createAssigned = (project, name, member) => request(project + '/tasks', {
      method: 'POST', status: 201, cookie: owner.cookie, body: { title: name, assigneeIds: [member.user.id] },
    });
    await createAssigned(projectPath, 'Shared notice', manager);
    await createAssigned(privatePath, 'Second project notice', manager);
    await createAssigned(projectPath, 'Peer notice', peer);
    assert.equal(await unread(manager), 2);
    assert.equal(await unread(peer), 1);
    await markAll(manager);
    assert.equal(await unread(manager), 0);
    assert.equal(await unread(peer), 1);
    const marked = (await inbox(manager)).items;
    assert.equal(marked.length, 2);
    assert.ok(marked.every(item => item.readAt));
    await markAll(manager);
    assert.deepEqual((await inbox(manager)).items, marked);
    await update({ assigneeIds: assignees });
    const unhidden = await inbox(manager, '?unreadOnly=true');
    assert.equal(await unread(manager), 32);
    assert.equal(unhidden.items[0].kind, 'ASSIGNMENT');
    const oldestUnread = await inbox(manager, '?unreadOnly=true&before=' + unhidden.nextBefore);
    assert.ok(oldestUnread.items.some(item => item.id === mention.id), 'bulk mark must leave hidden notifications unread');
  });

  await t.test('file previews and downloads require membership and survive archive and restore', async () => {
    const form = new FormData();
    const name = '协作记录.txt';
    form.append('file', new Blob([content], { type: 'text/plain' }), name);
    attachment = await json(taskPath + '/attachments', { method: 'POST', status: 201, cookie: roster.member.cookie, body: form });
    assert.equal(attachment.name, name);
    assert.equal(attachment.size, Buffer.byteLength(content));
    assert.equal(attachment.previewKind, 'text');
    assert.deepEqual((await json(taskPath + '/attachments', { cookie: roster.owner.cookie })).map(file => file.id), [attachment.id]);
    const download = taskPath + '/attachments/' + attachment.id + '/download';
    const preview = taskPath + '/attachments/' + attachment.id + '/preview';
    const response = await request(download, { cookie: roster.owner.cookie });
    assert.equal(response.headers.get('content-type'), 'application/octet-stream');
    assert.match(response.headers.get('content-disposition'), /^attachment/);
    assert.equal(await response.text(), content);
    await request(download, { status: 401 });
    await request(download, { status: 404, cookie: roster.outsider.cookie });
    await request(download.replace(projectPath, privatePath), { status: 404, cookie: roster.owner.cookie });

    const inline = await request(preview, { cookie: roster.owner.cookie });
    assert.match(inline.headers.get('content-type'), /^text\/plain/);
    assert.equal(inline.headers.get('content-disposition'), 'inline');
    assert.equal(inline.headers.get('cache-control'), 'no-store');
    assert.equal(inline.headers.get('cross-origin-resource-policy'), 'same-origin');
    assert.match(inline.headers.get('content-security-policy'), /sandbox/);
    assert.equal(await inline.text(), content);
    const partial = await request(preview, { status: 206, cookie: roster.member.cookie, range: 'bytes=0-3' });
    assert.equal(partial.headers.get('content-range'), 'bytes 0-3/' + attachment.size);
    assert.equal(await partial.text(), content.slice(0, 4));
    const invalidRange = await request(preview, { status: 416, cookie: roster.member.cookie, range: 'bytes=9999-' });
    assert.equal(invalidRange.headers.get('content-range'), 'bytes */' + attachment.size);
    assert.equal((await invalidRange.json()).error.code, 'INVALID_RANGE');
    await request(preview, { status: 401 });
    await request(preview, { status: 404, cookie: roster.outsider.cookie });
    await request(preview.replace(projectPath, privatePath), { status: 404, cookie: roster.owner.cookie });

    for (const [name, bytes, mime] of [
      ['page.html', '<p>Example</p>', 'text/html'],
      ['large.txt', 'a'.repeat(1024 * 1024 + 1), 'text/plain'],
    ]) {
      const unsupported = new FormData();
      unsupported.append('file', new Blob([bytes], { type: mime }), name);
      const file = await json(taskPath + '/attachments', { method: 'POST', status: 201, cookie: roster.member.cookie, body: unsupported });
      assert.equal(file.previewKind, null);
      const filePath = taskPath + '/attachments/' + file.id;
      const unavailable = await json(filePath + '/preview', { status: 415, cookie: roster.member.cookie });
      assert.equal(unavailable.error.code, 'PREVIEW_UNAVAILABLE');
      assert.match((await request(filePath + '/download', { cookie: roster.member.cookie })).headers.get('content-disposition'), /^attachment/);
    }

    await patch({ isDeleted: true });
    await request(taskPath + '/attachments', { method: 'POST', status: 409, cookie: roster.member.cookie, body: form });
    await request(download, { cookie: roster.member.cookie });
    await request(preview, { cookie: roster.member.cookie });
    await patch({ isDeleted: false });
    assert.equal(task.isDeleted, false);
    assert.equal(task.attachmentCount, 3);
    await request(projectPath + '/members/' + roster.member.user.id, { method: 'DELETE', status: 204, cookie: roster.owner.cookie });
    await request(download, { status: 404, cookie: roster.member.cookie });
    await request(preview, { status: 404, cookie: roster.member.cookie });
    await request(taskPath + '/comments', { status: 404, cookie: roster.member.cookie });
    await request(taskPath + '/activity', { status: 404, cookie: roster.member.cookie });
    assert.equal((await snapshot(roster.member)).unreadNotifications, 0);
    assert.deepEqual((await json('/notifications', { cookie: roster.member.cookie })).items, []);
    const activity = await json(taskPath + '/activity', { cookie: roster.owner.cookie });
    assert.deepEqual(activity.items[0].changes.assignees, {
      from: [{ id: roster.member.user.id, name: roster.member.user.name }], to: [],
    });
    assert.deepEqual((await snapshot(roster.member)).projects, []);
    assert.deepEqual((await snapshot(roster.member)).tasks, []);
    const ownerTasks = (await snapshot(roster.owner)).tasks;
    assert.deepEqual(ownerTasks.find(item => item.id === task.id).assigneeIds, []);
    assert.ok(ownerTasks.some(item => item.createdById === roster.member.user.id));
  });

  await t.test('weekly CSV reports are owner-only and group tasks by date and current status', async () => {
    const { owner, manager, member, outsider } = roster;
    const today = new Intl.DateTimeFormat('sv-SE', {
      timeZone: process.env.REMINDER_TIME_ZONE || 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date());
    const day = offset => new Date(Date.parse(today + 'T00:00:00Z') + offset * 86_400_000).toISOString().slice(0, 10);
    const project = await json('/projects', { method: 'POST', status: 201, cookie: owner.cookie, body: { name: '发布周报' } });
    const path = '/projects/' + project.id;
    for (const account of [manager, member]) {
      await request(path + '/members', { method: 'POST', status: 201, cookie: owner.cookie, body: { email: account.user.email } });
    }
    await request(path + '/members/' + manager.user.id, { method: 'PATCH', cookie: owner.cookie, body: { role: 'MANAGER' } });
    const create = (body, cookie = owner.cookie, project = path) => json(project + '/tasks', { method: 'POST', status: 201, cookie, body });
    const update = (task, changes) => json(path + '/tasks/' + task.id, {
      method: 'PATCH', cookie: owner.cookie, body: { version: task.version, ...changes },
    });
    await update(await create({ title: '本期完成', dueDate: day(-1) }), { status: 'COMPLETED' });
    await update(await create({ title: '本期进行中', dueDate: day(2), priority: 'HIGH', assigneeIds: [member.user.id] }), { status: 'IN_PROGRESS' });
    await update(await create({ title: '逾期且进行中', dueDate: day(-8) }), { status: 'IN_PROGRESS' });
    await create({ title: '=1+1,"复核"\n第二行', dueDate: day(-1) });
    await create({ title: '今天到期尚未开始', dueDate: today });
    await create({ title: '没有日期尚未开始' });
    await update(await create({ title: '已归档的逾期任务', dueDate: day(-1) }), { isDeleted: true });
    await create({ title: '其他项目的逾期任务', dueDate: day(-1) }, owner.cookie, privatePath);
    // Even a member with an assigned task cannot download the whole project.
    const endpoint = path + '/reports/weekly';
    const query = (start, end, lang = 'zh-CN') => '?start=' + start + '&end=' + end + '&lang=' + lang;
    const thisPeriod = endpoint + query(day(-2), today);
    await request(thisPeriod, { status: 401 });
    await request(thisPeriod, { status: 403, cookie: member.cookie });
    await request(thisPeriod, { status: 403, cookie: manager.cookie });
    await request(thisPeriod, { status: 404, cookie: outsider.cookie });
    for (const extra of [query(today, day(-1)), query('2028-02-30', today), '?start=' + today, query(today, today, 'fr')]) {
      await request(endpoint + extra, { status: 400, cookie: owner.cookie });
    }
    const report = await request(thisPeriod, { cookie: owner.cookie });
    assert.match(report.headers.get('content-type'), /^text\/csv; charset=utf-8$/i);
    assert.equal(report.headers.get('cache-control'), 'no-store');
    assert.equal(report.headers.get('content-disposition')?.replaceAll('"', ''), 'attachment; filename=taskflow-weekly-' + day(-2) + '_' + today + '.csv');
    const csv = Buffer.from(await report.arrayBuffer()).toString('utf8');
    assert.ok(csv.startsWith('\uFEFF"项目","周报分类","任务标题"'));
    assert.ok(csv.includes('"已完成","本期完成","","已完成"'));
    assert.ok(csv.includes('"进行中","本期进行中","member","进行中","高"'));
    assert.ok(csv.includes('"已逾期","逾期且进行中","","进行中"'));
    assert.equal(csv.match(/逾期且进行中/g)?.length, 1);
    assert.ok(csv.includes('"\'=1+1,""复核""\n第二行"'));
    for (const excluded of ['今天到期尚未开始', '没有日期尚未开始', '已归档的逾期任务', '其他项目的逾期任务']) {
      assert.ok(!csv.includes(excluded), excluded);
    }
    const sameDay = await request(endpoint + query(today, today, 'en'), { cookie: owner.cookie });
    assert.ok((await sameDay.text()).includes('"Completed","本期完成"'));
    const future = await request(endpoint + query(day(1), day(2), 'zh-TW'), { cookie: owner.cookie });
    const futureCsv = await future.text();
    assert.ok(futureCsv.startsWith('"專案","週報分類","任務標題"'));
    assert.ok(!futureCsv.includes('本期完成'));
    const prior = await request(endpoint + query(day(-12), day(-10)), { cookie: owner.cookie });
    assert.equal((await prior.text()).trimEnd().split('\r\n').length, 1);
  });
});
