import { DOORS, PLACEABLE, build, closeDoorway, doorKind, doorwayAt, itemName, placeNear, previewBuild, roomName, setDoorKind, wallOptions, wallTitle } from './QuickBuild.js';
import { faceLabel } from './EditorPicking.js';
import { billboardWall } from '../core/levels/document/Billboard.js';
import { FACES } from '../core/levels/document/LevelContent.js';
import { connectableFace, portFrame } from '../core/levels/document/RoomMath.js';

/** The bar under the 3D view: what you picked, and what you can do with it. It always offers the
 * next likely step as plain buttons, so nobody has to know about the right-click menu. */

/** @typedef {import('../levelDocument.js').Face} Face */
/** @typedef {{ kind: 'room' | 'wall' | 'content', roomId: string, face: Face | null, point: readonly number[], contentId: string, connectionId: string, count: number }} Picked */
/** @typedef {{ model: () => import('./EditorDocument.js').default, viewport: import('./EditorViewport.js').default, run: (action: () => void) => boolean,
 *   pick: (target: { roomId: string, face?: Face, contentId?: string, connectionId?: string }) => void,
 *   move: () => void, details: () => void, remove: () => void, resize: () => void, duplicate: () => void, playHere: () => void, more: () => void, paint: (target: import('./PaintPanel.js').PaintTarget) => void,
 *   billboard: (target: import('./BillboardPanel.js').BillboardTarget) => void }} BarActions */
/** @typedef {{ label: string, detail?: string, problem?: string, current?: boolean, preview?: string, action: () => void }} BarButton */

export default class BuildBar {
  /** @param {HTMLElement} host @param {BarActions} actions */
  constructor(host, actions) {
    this.actions = actions; this.host = host;
    this.title = document.createElement('strong'); this.hint = document.createElement('span'); this.hint.className = 'build-hint';
    const head = document.createElement('p'); head.className = 'build-head'; head.append(this.title, this.hint);
    this.groups = document.createElement('div'); this.groups.className = 'build-groups';
    host.append(head, this.groups);
    this.rest = '';
    /** Focus is being put back, not moved by the author. */ this.quiet = false;
    /** @type {import('./QuickBuild.js').WallTarget | null} */ this.target = null;
  }

  /** @param {string} text @param {boolean} [bad] */
  say(text, bad = false) { this.hint.textContent = text; this.hint.classList.toggle('bad', bad); }

  /** @param {Picked} picked */
  update(picked) {
    const model = this.actions.model(), room = model.room(picked.roomId);
    this.actions.viewport.showGhost([]); this.target = null;
    /** @type {{ label: string, buttons: BarButton[] }[]} */ let groups;
    let title, hint;
    if (picked.count > 1) { title = `${picked.count} selected`; hint = 'Shift-click adds or removes one.'; groups = [{ label: '', buttons: [{ label: 'Move together', action: this.actions.move }, { label: 'Delete all', action: this.actions.remove }] }]; }
    else if (picked.kind === 'content') ({ title, hint, groups } = this.item(picked));
    else if (picked.kind === 'wall' && picked.face) ({ title, hint, groups } = this.wall(picked, picked.face));
    else {
      title = roomName(room); hint = 'Click a wall to build from it, or the floor to place things. Or pick one here.';
      const walls = FACES.filter(face => connectableFace(room, face)).map(face => ({ label: faceLabel(room, face), detail: `Pick the ${faceLabel(room, face).toLowerCase()}, then choose what to add.`, action: () => this.actions.pick({ roomId: room.id, face }) }));
      groups = [{ label: 'Walls', buttons: walls }, { label: 'This room', buttons: [{ label: 'Change size…', action: this.actions.resize }, { label: 'Paint…', detail: 'Colours and patterns for its walls, or draw your own.', action: () => this.actions.paint({ roomId: room.id, face: null }) }, { label: 'Copy', detail: 'Adds a copy of this room beside it.', action: this.actions.duplicate }, { label: 'Delete', action: this.actions.remove }, { label: 'Fly from here', detail: 'Playtest starting in this room.', action: this.actions.playHere }] }];
    }
    this.title.textContent = title; this.rest = hint; this.say(hint);
    // Keep the keyboard where it was: on the same button, else at the start of the bar.
    const focused = document.activeElement instanceof HTMLElement && this.groups.contains(document.activeElement) ? document.activeElement.textContent : null;
    this.groups.replaceChildren(...groups.filter(group => group.buttons.length).map(group => this.group(group)));
    if (focused === null) return;
    const buttons = [...this.groups.querySelectorAll('button')], next = buttons.find(button => button.textContent === focused) ?? buttons[0];
    this.quiet = true; next?.focus(); this.quiet = false;
  }

  /** @param {{ label: string, buttons: BarButton[] }} group */
  group({ label, buttons }) {
    const root = document.createElement('div'); root.className = 'build-group'; root.setAttribute('role', 'group');
    if (label) { root.setAttribute('aria-label', label); const name = document.createElement('span'); name.className = 'build-label'; name.textContent = label; root.append(name); }
    for (const entry of buttons) {
      const button = document.createElement('button'); button.type = 'button'; button.textContent = entry.label; button.classList.toggle('blocked', !!entry.problem);
      // Not `disabled`: a blocked button still says why when you point at it.
      if (entry.problem) button.setAttribute('aria-disabled', 'true');
      if (entry.current !== undefined) button.setAttribute('aria-pressed', String(entry.current));
      const show = () => { if (this.quiet) return; this.say(entry.problem || entry.detail || this.rest, !!entry.problem); this.actions.viewport.showGhost(entry.preview && !entry.problem && this.target ? previewBuild(this.actions.model(), this.target, entry.preview).rooms : []); };
      const hide = () => { this.say(this.rest); this.actions.viewport.showGhost([]); };
      button.onpointerenter = show; button.onfocus = show; button.onpointerleave = hide; button.onblur = hide;
      button.onclick = () => { if (entry.problem) { this.say(entry.problem, true); return; } entry.action(); };
      root.append(button);
    }
    return root;
  }

  /** @param {Picked} picked @param {Face} face */
  wall(picked, face) {
    const { model: get, run, pick, viewport } = this.actions, model = get(), room = model.room(picked.roomId), target = { roomId: room.id, face, point: picked.point };
    this.target = target;
    const frame = portFrame(room, face), floor = frame.axis === 1 && frame.direction < 0;
    const doorway = doorwayAt(model, target, picked.connectionId), all = wallOptions(model, target), full = all.length > 0 && all.every(option => option.problem);
    const options = full && (doorway || floor) ? [] : all; // Nothing fits: the doors or items matter more than a row of dead buttons.
    const add = { label: floor ? 'Dig' : 'Add', buttons: options.map(option => ({ label: option.label, detail: option.detail, problem: option.problem, preview: option.key, action: () => {
      /** @type {{ id: string, end: Face } | null} */ let added = null;
      if (!run(() => { added = build(get(), target, option.key); }) || !added) return;
      const { id, end } = /** @type {{ id: string, end: Face }} */ (added);
      // Its far wall is picked next, so a mine grows piece by piece.
      pick({ roomId: id, ...(connectableFace(get().room(id), end) ? { face: end } : {}) }); viewport.reveal(id);
    } })) };
    const now = doorway ? doorKind(model, doorway.id) : '';
    const door = { label: 'Doorway', buttons: doorway ? [...DOORS.map(kind => ({ label: kind.label.replace('Door: ', '').replace(/^./, letter => letter.toUpperCase()), detail: kind.detail, current: kind.key === now, action: () => { run(() => { setDoorKind(get(), doorway.id, kind.key); }); } })),
      { label: 'Wall it up', detail: 'Closes this doorway for good.', action: () => { run(() => closeDoorway(get(), doorway.id)); } }] : [] };
    const place = { label: 'Place here', buttons: floor ? PLACEABLE.map(entry => ({ label: entry.kind === 'spawn' ? 'Player start' : entry.kind === 'exit' ? 'Exit' : entry.label,
      detail: entry.kind === 'enemy' ? `Adds a ${entry.label.toLowerCase()} robot where you clicked.` : entry.kind === 'spawn' || entry.kind === 'exit' ? `Moves the ${entry.kind === 'spawn' ? 'player start' : 'exit'} to where you clicked.` : `Adds it where you clicked.`,
      action: () => { let id = ''; if (run(() => { id = placeNear(get(), room.id, picked.point, entry.kind, entry.type); })) pick({ roomId: room.id, contentId: id }); } })) : [] };
    const hint = !connectableFace(room, face) ? 'Sloped sides stay solid. Build from either end of this tunnel.' : floor ? full ? 'Place something where you clicked. There is no space to dig here.' : 'Place something where you clicked, or dig down.'
      : doorway ? `Leads to ${roomName(model.room(doorway.other))}. ${full ? 'Choose a door. There is no space for more on this wall.' : 'Choose a door, or add more beside it.'}` : full ? all[0].problem : 'What goes behind this wall? The doorway is cut for you.';
    const back = { label: '', buttons: [{ label: 'Paint…', detail: `Colours and patterns for this ${frame.axis !== 1 ? 'wall' : floor ? 'floor' : 'ceiling'}, or draw your own.`, action: () => this.actions.paint({ roomId: room.id, face }) },
      ...(billboardWall(room, face) ? [{ label: 'Billboard…', detail: 'Hang a poster on this wall. Only for show: nothing collides with it.', action: () => this.actions.billboard({ roomId: room.id, face, point: picked.point }) }] : []), { label: 'Whole room', detail: 'Pick the room itself: size, copy, delete.', action: () => pick({ roomId: room.id }) }, { label: 'All tools…', detail: 'Exact openings and everything else. Right-clicking does the same.', action: this.actions.more }] };
    return { title: wallTitle(model, target), hint, groups: [...(floor ? [place] : []), ...(doorway ? [door] : []), add, back] };
  }

  /** @param {Picked} picked */
  item(picked) {
    const { model: get, run } = this.actions, model = get(), content = /** @type {any} */ (model.content(picked.contentId)), fixed = content.kind === 'spawn' || content.kind === 'exit';
    const required = content.kind === 'enemy' && model.document.mission.requiredEnemyIds.includes(content.id);
    return { title: `${itemName(content)} · ${roomName(model.room(content.roomId))}`, hint: content.kind === 'billboard' ? 'Only for show: nothing collides with it.' : fixed ? 'Move it to where the flight should begin or end.' : content.kind === 'relay' || content.kind === 'reactor' ? 'The pilot must deal with it before the exit opens.' : 'Click the floor to place something else.', groups: [{ label: '', buttons: [
      { label: 'Move it', detail: content.kind === 'billboard' ? 'Drag the arrows: along the wall, or across to another one.' : 'Drag the coloured arrows in the view.', action: this.actions.move },
      ...(content.kind === 'billboard' ? [{ label: 'Poster and size…', action: () => this.actions.billboard({ roomId: content.roomId, face: content.face, id: content.id }) }] : []),
      ...(content.kind === 'enemy' ? [{ label: 'Must be destroyed', detail: required ? 'The exit stays shut until it is destroyed. Press to make it optional.' : 'It can be left alone. Press to keep the exit shut until it is destroyed.', current: required,
        action: () => { run(() => get().updateContent(content.id, content.roomId, content.position, !required)); } }] : []),
      ...(content.kind === 'log' || content.kind === 'survivor' || content.kind === 'reactor' ? [{ label: content.kind === 'log' ? 'Write the text…' : content.kind === 'survivor' ? 'Name them…' : 'Strength…', action: this.actions.details }] : []),
      ...(fixed ? [] : [{ label: 'Delete it', action: this.actions.remove }]), { label: 'All tools…', action: this.actions.more }] }] };
  }
}
