# Level editor tutorial

Build and play your first Kestrel Salvage mission in about fifteen minutes. The same ten steps are available inside the editor: choose **Start the tutorial** on the hint bar of a new mine, or **Tutorial** next to the title at any time. The in-editor guide ticks each step off as you do it.

Open the editor from the game's main menu (**LEVEL DESIGNER**) or at `/editor.html`. It opens on a choice:

- **A starter world**: First Dig, Ring Run, The Shaft, Crossroads or Reactor Run. Each one already works, so you can fly it first and then change it.
- **Empty room**: start from scratch. The steps below begin here.
- **Continue**, when you left a mine unfinished in this browser. If you choose something else instead, the unfinished mine moves to My Levels.
- Your saved levels, a finished mission to look inside, or a JSON file.

**New or open…** in the top bar brings this screen back.

**The one thing to know:** click something, and the bar under the view shows what you can do with it. A wall takes hallways, rooms and doors; the floor takes robots and items. Pointing at a button outlines what it would add. Right-clicking opens the full list of tools at that exact point.

## 1. Look around

- **Drag** in the view to orbit, **right-drag** to pan and **scroll** to zoom.
- **1–4** switch between 3D, Top, Front and Side views. **F** focuses the selection.
- **Click** a wall, floor or item to pick it. Walls between you and a room are cut away; turn the view to reach them. The panel on the right shows its properties in tabs: Room, Wall, Content and Connections.

## 2. Add a second room

Click a wall of the room. In the bar under the view, choose:

- **Hallway**, **Room** or **Cavern**. The doorway is cut for you. Pieces shrink if space is short; a faded button says why it does not fit.
- **Ramp up**, **Ramp down**, **Bend left** or **Bend right** for sloped and slanted tunnels. A floor or ceiling offers **Shaft down** or **Shaft up** instead.
- **Hallway to …** when another room faces this wall: it digs straight across and closes a loop.

The far wall of the new piece is picked next, so you can keep going: hallway, room, hallway.

For an exact spot on the wall, or an exact slope, right-click the wall and use **Attach room at this point** and its neighbours.

Resize a room by dragging with **Stretch** (R) or with **Resize and keep connections…** on the Room tab. Attached rooms move with it.

## 3. Name a room

Click the room, then click the **Room name** box on the right-hand side of the screen, directly under the selected room's title (it is there whichever tab is open; **Mine name** at the top left names the whole level), type a name and press Enter. Or right-click inside the room and choose **Name this room…**. Click into the box before typing: with the 3D view focused, letters such as Q, W, E and R are tool shortcuts. The name appears in the room list and story triggers, and in the pilot's guide during the mission ("Location: Pump hall"). Naming a room saves the level in format 14.

## Paint the walls

Click a wall and press **Paint…** in the bar under the view. The view turns to that wall, and pressing a picture changes it at once: bare rock, metal plates, hazard stripes, or a pattern of your own. Choose **This wall**, **All walls** or **Whole room** first.

**Draw your own…** opens a drawing board:

- Start from bricks, arrows, a danger sign and others, or from nothing.
- Paint with the pen or fill an area. **Mirror** paints both halves at once. The arrow keys, Space and 0–5 work too.
- Up to five colours. **Glows in the dark** lights one up, for signs and lamps.
- *On the wall* shows how the tile repeats. Changing a pattern later changes every wall that uses it.

A mine holds 12 patterns. Ones you drew before appear under **From your other mines**. In a headset, **Paint it** in the wall menu uses the same patterns; drawing is done on the page.

## Put up a billboard

Click a wall and press **Billboard…** in the bar under the view, then press a poster. It hangs where you clicked, or in the nearest free spot. Press another poster or a size to change it. Click a billboard later to move it, change it or delete it; dragged across the room, it hangs on the nearest wall.

Billboards are only for show: ships fly past them and nothing collides with them. A doorway cannot be cut through one, so move it first. A mine holds 24. In a headset, choose **Put up a billboard** in the wall menu.

## 4. Place an enemy

Click the floor of a room and press **Scout**, **Fighter**, **Bomber**, **Destroyer** or **Boss**. The exit stays shut until every robot marked **Must be destroyed** is gone; click a robot to change that. **Move it** shows arrows to drag.

The same row places health and ammo pickups, relays, reactors, data logs and trapped miners. It also moves the player start and the exit. Placing two things in one spot puts them side by side.

## 5. Lock the way with a door

Click a doorway's cyan frame, or the wall around it, and choose in the bar:

| Button | How the pilot opens it |
| --- | --- |
| Shoot to open | Shoot it |
| Hidden door | Shoot the hidden wall |
| Opens with a relay | Activate the linked relay (R) |
| Force field with a relay | Activate the linked relay; blocks ships and shots until then |
| Open doorway | Always open |
| Wall it up | Closes the doorway for good, unless a room needs it |

A new relay appears near the player start; move it where you like. **Add or edit door…** in the right-click menu links a relay you placed yourself. Relays and reactors are objectives too; **Reactor escape…** in the top bar turns one into a timed escape.

## 6. Move the exit

Click the floor of the far room and press **Exit**. The mission completes when the pilot has cleared the required enemies and relays and flies into the green exit ring.

## 7. Tell the story

Open **Story line…** in the top bar to put this mine in a campaign and write what the pilot reads: the campaign's opening, the briefing before this mission, and the ending after the last one.

Open **Radio…** in the top bar and choose **Add radio message**. Set a speaker, the text and when it plays:

- at mission start;
- when the pilot enters a room;
- when a relay is activated or a reactor destroyed;
- when a robot is destroyed.

Messages with the same trigger play in list order; **Earlier** and **Later** reorder them.

## 8. Hide a data log or a trapped miner

Click a floor and press **Data log** or **Trapped miner**, then **Write the text…** or **Name them…**. Logs are read later in the pause-menu mission log. Miners count as rescued when the pilot flies close and then reaches the exit. Both are optional objectives with score bonuses.

## 9. Playtest

**Playtest level** flies the mission as it stands. **Playtest from this room** (Room tab or right-click menu) starts the ship in the selected room, for testing a late section. **Return to editor** brings you back with your document and undo history intact.

If something is wrong, the bar under the view lists it and blocks export and playtest. Click an issue to jump to the room, item or opening concerned.

## 10. Save and share

- **Save to My Levels** keeps the level in this browser. In the game, **MY LEVELS** plays it.
- **New campaign** in My Levels chains several levels into a story with a briefing before each mission.
- **Export JSON** (or **Export campaign**) downloads a file you can share; others load it with **Import level JSON** or **Import campaign**.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| Q / W / E / R | Select / Move / Rotate / Stretch |
| Delete or Backspace | Delete the selected item, room or group |
| Shift- or Ctrl-click | Add to or remove from the selection |
| Ctrl+Z / Ctrl+Y | Undo / Redo (the buttons' tooltips name the edit) |
| F | Focus the selection |
| 1 / 2 / 3 / 4 | 3D / Top / Front / Side view |
| Shift+F10 or the Menu key | Open the right-click menu from the keyboard |
| Esc | Close a menu or cancel a drag |

## Tips

- Every edit can be undone, including group moves and deletes.
- Your work is saved as a browser draft as you go; after a crash or reload, **Restore draft** brings it back.
- **New or open… → Signal Breach** loads a finished mission with story, logs and miners, to take apart.
- **All tools…** in the bar is the right-click menu.
- The format reference is in [level document format](LEVEL_DOCUMENT_FORMAT.md).
