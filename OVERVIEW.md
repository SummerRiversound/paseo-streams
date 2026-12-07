# Streams

Streams lets one coordinator chat run a stream of related work. You send tasks to the coordinator; it starts a thread (another Paseo agent) for each piece of work, and every thread starts from the same instructions and shared notes. An Overview pane beside the chat shows each thread's state and the documents threads wrote. The layout follows the Projects mode in the Code tab of the Claude desktop app.

## What you see

- **Streams screen.** A Streams row in the sidebar opens a list of your streams. Each card shows the stream's threads by state and its last activity. **New stream** asks for a title (any language), an optional goal, repositories picked from your Paseo projects or typed as a path with folder completion, and files or folders to link into the stream's context; ⌘Enter creates it and opens it.
- **Coordinator chat and Overview pane.** Opening a stream shows the coordinator chat with the Overview pane on its right, with Threads and Context tabs. Threads are grouped as Ready for review, Waiting on you, Working, Landing, Idle and Resolved; search by title or show one state. A thread with a pull request shows its number.
- **Opening a thread.** Pressing a thread in the panel, the sidebar or the chat opens it beside the Threads list, with the coordinator chat in view; the Threads tab next to it is the way back. A thread working in a repository worktree opens in that worktree's workspace, whose header shows the way back to the stream, the thread's state and age, and its pull request.
- **Thread buttons.** Above a thread's message box, **N waiting · Next ›** jumps to the next thread that waits on you, and the **Thread** menu marks the thread resolved or reopens it, opens its pull request, shows the coordinator chat, or archives the thread.
- **Header.** The stream name menu switches streams, opens the settings or archives the stream. The Overview button shows or hides the pane and carries a dot while a thread waits on you. The gear opens the stream settings.
- **Threads in the chat.** Each thread the coordinator starts shows as a line in its chat with the thread's live state.
- **Stream settings.** Edit the goal, the model new threads start on, the instructions, the memory and the repositories.
- **Archiving.** Archiving a stream archives its coordinator, its threads and the workspaces that hold only them, and moves its folder to `~/Streams/.archived`.
- **Artifacts and Context.** Documents threads wrote appear as cards at the top of the panel. The Context tab lists the files you added and the files threads wrote; pressing one opens it in Paseo's file view.
- **Suggested threads.** When the work is not clear yet, the coordinator suggests threads instead of starting them. With the Generative UI plugin installed, the suggestions show as a card with a Start button per thread; without it, as a numbered list.
- **Notifications.** Streams notifies you when the coordinator replies, when a thread stops with an error and when a thread waits for your answer, unless you are looking at that agent. Mute them under Settings → Notifications.
- **Waiting count.** The Streams sidebar row shows how many threads wait on you: a pending permission or an error.
- **Sidebar view.** Choose **Streams** under Settings → Sidebar to see each stream with its coordinator and threads by state, above your other workspaces.

## How it works

Each stream is a folder, `~/Streams/<name>`, holding:

- `stream.json`: the title, goal, repositories, coordinator agent and its workspace. The folder name comes from the title.
- `INSTRUCTIONS.md`: standing instructions for every agent of the stream. Edit it yourself.
- `MEMORY.md`: notes every agent of the stream reads when it opens and adds to when asked to remember something.
- `artifacts/` for documents threads write, and `context/` for files you add; paths picked when creating the stream are linked there.

The coordinator is a Claude agent in its own workspace, in auto mode, on Paseo's default Claude model. Threads are Paseo agents carrying the stream's label. Like a Claude project's sessions, a stream's coordinator and threads are background agents: they stay out of Paseo's workspace lists, tabs and notifications and show in Streams instead, while Paseo search still finds them. For work that changes code in one of the stream's repositories, the coordinator first creates a worktree workspace in that repository and starts the thread there. Threads report back to the coordinator when they finish.

## Setup

- Paseo 0.19.1 or later, with the Claude provider available. Tested on macOS.
- Optional: the Generative UI plugin, for suggestion cards.
- There are no plugin-wide settings. Streams always live in `~/Streams`.
- The plugin's screens follow Paseo's language setting in English and Korean; other languages show English.

## Data and permissions

- The plugin reads and writes only inside `~/Streams`.
- When an agent of a stream opens, the plugin adds the coordinator instructions, the stream's goal and repository paths, `INSTRUCTIONS.md`, `MEMORY.md` and the stream folder paths to that agent's system prompt. That text is sent to the agent's provider with every turn. Instructions and notes are cut at 16,000 characters each.
- Pull request state comes from Paseo's own GitHub information for each workspace. The plugin makes no network requests.
- The coordinator runs in auto mode and threads write to `MEMORY.md` and `artifacts/`, so agents of a stream edit files in its folder without asking.

## Limits

- Landing means an approved, open pull request; Paseo does not report auto-merge or merge queues.
- A thread also resolves on its own when its pull request merges or after a week without activity, unless you reopened it.
- The coordinator's task message shows in the thread as Paseo's usual message bubble.
- On phones the stream's way back sits in the workspace menu (`···`), since Paseo keeps plugin header buttons there on narrow screens.
- The sidebar view redraws the workspace list without Paseo's badges, pull request marks or pinning.
- Plugins cannot open the system file dialog, so files and folders are picked by typing a path; there is no upload button.
