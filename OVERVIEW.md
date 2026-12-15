# Streams

**One conversation runs a stream of work.**

Streams is inspired by [Projects in Claude Code](https://code.claude.com/docs/en/claude-projects), where one conversation coordinates a stream of related work across parallel sessions that share instructions and memory. Streams brings that way of working to Paseo, with Paseo agents running on your own machine. It is an independent plugin, not made by or affiliated with Anthropic.

You send work to one coordinator chat. It starts a thread, another Paseo agent, for each task, and every thread starts from the same instructions and shared notes. An Overview pane beside the chat shows what is working, what waits on you and what each thread produced.

## What it does

- **One coordinator, many threads.** Paste a bug, a stack trace or a list of tasks into the coordinator chat. It answers quick questions itself, starts a thread per piece of work, sends follow-ups to the thread already on a task, and tells you when threads finish. Each thread it starts shows as a live line in the chat.
- **Shared instructions and memory.** Every agent of a stream starts from the stream's goal, its instructions and its memory notes. A rule you state once, such as which branch to target, reaches every thread, and a pitfall one thread records is there for the next.
- **Overview pane.** Threads are grouped as Ready for review, Waiting on you, Working, Landing, Idle and Resolved, with pull request numbers, search by title and a filter by state. Documents threads write appear as cards at the top, and the Context tab lists the files you added.
- **Streams screen.** Streams lists your streams on the left, each with its initial, its thread counts, when it last did something and marks for **Paused**, **Needs reply** and **Coordinator stopped**. Pressing one shows it on the right without leaving the screen: **Summary** has what needs your reply, what is working, the cost and the last activity, then each question a thread asked you with **Go answer**, then the documents threads wrote; **Threads** lists its threads by state, **Artifacts** its files, **Usage** its cost and **Settings** its name, goal, thread model, instructions, memory and repositories. The stream menu's **Stream settings** and the settings button in a stream's header open this Settings tab. **Open** goes to the coordinator chat, and **⋯** renames (on the Settings tab), restarts the coordinator, brings in a session, archives or deletes. On a phone or a narrow window the list fills the screen and a stream's preview opens on its own with a way back.
- **Threads in place.** Pressing a thread in the pane, the sidebar or the chat opens it as a tab next to the Overview pane, with the coordinator chat in view. A thread working in a repository worktree opens in that workspace, whose header leads back to the stream and shows the thread's state and pull request. Above any thread's message box, **N waiting · Next ›** jumps to the next thread that needs you, and the **Thread** menu marks it resolved or reopens it, opens its pull request, shows the coordinator chat or archives it.
- **Repositories and worktrees.** Give a stream its repositories when you create it. A thread that changes code works in its own worktree of that repository.
- **Out of your workspace list.** A stream's coordinator and threads run as background agents, so they stay out of Paseo's workspace list and show under Streams. Choose **Streams** under Settings → Sidebar to see each stream with its threads by state above your other workspaces.
- **Notifications.** Streams notifies you when the coordinator replies, when a thread stops with an error, when a thread waits for a permission and when a thread ends its turn on a question for you, unless you are already looking at that agent.
- **New stream.** Name a stream in any language, add an optional goal, pick repositories from your Paseo projects or type a path with folder completion, and link files or folders into the stream's context. ⌘Enter creates it and opens it.
- **Suggested threads.** When the work is not clear yet, the coordinator suggests threads instead of starting them: a card with a Start button per thread when the Generative UI plugin is installed, a numbered list otherwise.
- **Restart and rename.** A stream whose coordinator stopped shows **Coordinator stopped** with a **Restart** button in Streams, **⋯ → Restart coordinator** in Streams and **Settings → Advanced → Restart coordinator** in Streams starts a new coordinator chat at any time. Threads keep running, and the new coordinator finds earlier threads by the stream label. **Name** on the Settings tab renames the stream everywhere it shows; its folder and label keep their first name.
- **Bring in a session.** Like Continue in project in Claude Projects, **Bring in a session…** in the stream menu, under **⋯** in Streams or on the stream's Settings tab hands an existing Paseo session outside any stream to the coordinator. The coordinator reads that conversation and picks up where it left off, starting a thread for the remaining work or telling you what is left; the session itself stays as it is.
- **Usage.** The stream's Usage tab in Streams shows what it cost: the total, the coordinator, then each thread by cost, archived ones included.
- **Pause and resume.** **Pause stream** in the stream menu or under Advanced on its Settings tab stops the coordinator and threads that are working, and the stream shows **Paused** on its row in Streams and in the Overview pane. While paused, a thread the stream starts is archived at once and the coordinator is told why. **Resume stream** lets work go on: the coordinator tells you which threads the pause interrupted and restarts none of them unless you ask.
- **Archive, reopen and delete.** Archiving a stream archives its coordinator, its threads and the workspaces that hold only them, and keeps the stream's files. The **Archived** section at the bottom of the Streams list holds archived streams, collapsed at first: pressing one shows **Reopen**, which moves it back and starts a new coordinator chat in a new workspace, and **Delete…**, which removes its folder. **Delete stream** in the stream menu or **⋯** archives a live stream, then deletes it. Delete always asks first in a dialog and cannot be undone; it leaves your repositories, branches and the files linked into the stream's context alone.

Streams itself never merges, pushes, archives or deletes anything you did not choose. What threads do in your repositories follows the coordinator, the stream's instructions and your answers.

## Requirements

Paseo 0.19.1 or later with the Claude provider. Tested on macOS in the desktop and web apps. The Generative UI plugin is optional. The plugin's screens follow Paseo's language setting in English and Korean; other languages show English. There are no plugin settings; streams live in `~/Streams`.

## How it works

Each stream is a folder, `~/Streams/<name>`, holding `stream.json` (title, goal, repositories, coordinator), `INSTRUCTIONS.md` (standing instructions you edit), `MEMORY.md` (notes agents add when asked to remember something), `artifacts/` for documents threads write and `context/` for files you add. Paths picked when you create a stream are linked into `context/`. Each stream's Settings tab in Streams holds its goal, the model and effort new threads start on, its instructions, memory and repositories.

The coordinator is a Claude agent in auto mode on Paseo's default Claude model. Threads are Paseo agents carrying the stream's label. The coordinator's own rules only route work: where your CLAUDE.md files or the stream instructions say how to work, ask, review or report, the coordinator and its threads follow those first. A thread that reads a repository starts in a workspace on that repository, and one that changes code starts in a worktree of it, so both load the repository's own instructions; only work touching no repository runs in the stream folder. A restarted coordinator starts in the old coordinator's workspace while that is still open, otherwise in a new one; the old chat is archived, after its threads are detached from it so Paseo does not archive them along with it. When the coordinator starts a thread without the stream's label, Streams tells it at once to archive the thread and create it again with the label, since such a thread starts without the stream's instructions and memory.

## Data and permissions

- Pausing sends each working agent of the stream a message that interrupts its turn and tells it to stop; stream.json records when the stream was paused and which agents were interrupted. An agent of a paused stream that opens is told to do no work until the stream resumes.
- When an agent of a stream opens, the plugin adds the coordinator instructions, the stream's goal and repository paths, `INSTRUCTIONS.md`, `MEMORY.md` and the stream folder paths to that agent's system prompt. That text goes to the agent's provider with every turn. Instructions are cut at 16,000 characters; of the notes, the newest 16,000 characters are kept. Agents are told to read `MEMORY.md` again before each new task, since other agents add notes while they work.
- Deleting a stream removes its folder under `~/Streams`; links in `context/` are removed as links, so the files and folders they point to stay. The plugin refuses to delete anything that resolves outside `~/Streams/.archived`.
- The plugin writes only inside `~/Streams`. To complete a typed path it lists the folder names under that path. Pull request state comes from Paseo's own GitHub information. The plugin makes no network requests.
- The coordinator runs in auto mode, and agents of a stream write `MEMORY.md` and `artifacts/` without asking.
- Notifications carry the stream's title and the agent's reply, error or request text.

## Limits

- Landing means an approved, open pull request; Paseo does not report auto-merge or merge queues.
- Paseo reports only permissions and errors as needing you, so a thread that ends its turn on a question is under **Waiting on you** only when it calls the plugin's `stream_waiting_on_user` tool, which threads are told to do. The mark clears when the thread's next turn starts.
- A thread also resolves on its own when its pull request merges or after a week without activity, unless you reopened it.
- Threads working in a repository worktree open in their own workspace rather than inside the Overview pane.
- Plugins cannot open the system file dialog, so files and folders are picked by typing a path.
- The Streams sidebar view redraws the workspace list without Paseo's badges, pull request marks or pinning.
- After a restart, threads an earlier coordinator started do not report their finish to the new coordinator chat; the new coordinator reads them with Paseo's agent list.
- Renaming a stream does not retitle its current coordinator chat, since plugins cannot rename agents; a restarted coordinator takes the new name.
- Pausing interrupts a turn but cannot cancel work an agent already started outside it, such as a background shell, and an agent that opened while the stream was paused keeps that note until it opens again; the resume message tells the coordinator the stream runs again.
- A reopened stream starts a new coordinator chat in a new workspace: Paseo cannot reopen archived workspaces, so the old chats and threads stay archived. A stream cannot be reopened while a live stream holds its folder name.
- Usage shows the cost Claude reports for each session. An agent that reports none shows "—" and stays out of the total, and the figures are what the provider reports, not a bill.
