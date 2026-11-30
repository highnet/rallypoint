# Rallypoint Swarm featuring Swarm Arena

Open on the Rallypoint Swarm homepage with Joaquin’s introduction, explain how that pitch became a running Arena swarm, then show the recorded 128-game head-to-head on November 26, 2026. The 62 wins, 45 losses, and 21 draws are from v0.12's perspective. The climb chart uses separate ladder estimates. Source [Arena chess workbench](https://swarm-arena-race.vercel.app/engines/chess).

## Quick look · 80 seconds

| Time | Shot | English narration |
| --- | --- | --- |
| 00:00–00:09 | Rallypoint Swarm homepage. | I'm Joaquin, and I built Rallypoint Swarm to answer a question. How do you get a team of agents to build a board game engine together? |
| 00:09–00:20 | Animated sequence showing how the wizard pitch became a running swarm. | Rallypoint Swarm turned one pitch into a running swarm. Its wizard defined the goal. Genesis set up the repo. The conductor dispatches agents, and the referee tests their changes. |
| 00:20–00:27 | Result card, then the verified match row. | Take chess. The Rallypoint Swarm referee tested the new engine against the previous release. The candidate won. |
| 00:27–00:36 | Chess improvement history, then the replay at speed. | Swarm Arena is one example. With Rallypoint Swarm, you bring your own goal and decide how to measure progress. |
| 00:36–00:50 | Rallypoint Swarm wizard, from pitch through generated setup. | Open the wizard at Rallypoint dot tools, slash swarm, slash wizard. Give it your goal and a way to measure success. It generates a setup prompt and config for your repo. |
| 00:50–01:02 | Existing Arena deployment and Protocol. | Rallypoint Swarm includes a wizard, conductor, referee, shared memory, and a starter dashboard. Its protocol coordinates claims, independent reviews, and checks before changes ship. |
| 01:02–01:14 | Fleet graph during the 24-hour replay, then a session detail. | In Fleet, watch Rallypoint Swarm work through the last twenty-four hours. Follow issues, branches, and reviews across the graph. Open a session to read the handoff. |
| 01:14–01:20 | Arena invitation and URL. | Try the Rallypoint Swarm wizard. Explore the live Swarm Arena. |

## Full cut

### Joaquin’s introduction and the result

| Shot | English narration |
| --- | --- |
| Rallypoint Swarm homepage | “I'm Joaquin, and I built Rallypoint Swarm to answer a question. How do you get a team of agents to build a board game engine together?” |
| How Rallypoint Swarm created and manages the Arena | “Rallypoint Swarm turned one pitch into a running swarm. Its wizard defined the goal. Genesis set up the repo. The conductor dispatches agents, and the referee tests their changes.” |
| Result card and verified match score | “Take chess. The Rallypoint Swarm referee tested the new engine against the previous release. The candidate won.” |
| Arena overview | “Rallypoint Swarm works with the goal you give it. Swarm Arena is one example, with engines for four board games.” |
| Chess climb and versions | “The chess climb shows how strength changed over time on a separate ladder. Open Versions to see what shipped and when.” |
| Replay from the match, then cut to the pitch | “Here are a few moves from the match. How can you get agents to work together and prove their changes work? Let's set up a Rallypoint Swarm.” |

### From pitch to launch

| Shot | English narration |
| --- | --- |
| Step 1 · Pitch | “Find the wizard at Rallypoint dot tools, slash swarm, slash wizard. Start with a pitch, like building stronger board game engines people can play.” |
| Step 2 · Goal | “Next, give the agents a shared goal. Here, every engine should improve over time, and every claim of improvement should have evidence behind it.” |
| Step 3 · Referee | “Now choose how to measure success. The referee gives the swarm a repeatable test. In chess, run matches against a baseline and compare the score.” |
| Step 4 · Targets | “Next, split the work into targets. Chess, Go, Othello, and Hex each get their own track. That gives each result a clear home.” |
| Step 5 · UI and words | “Choose what the dashboard should show and what to call it. For this project, viewers need to find engines, results, and the agents doing the work.” |
| Step 6 · Conductor | “Run sessions with Claude Code, Codex, Cursor, or another agent with a shell and GitHub CLI. The unattended conductor uses Claude Code with remote sessions.” |
| Step 7 · Setup, Genesis, and launch instructions | “The wizard generates your config, install commands, and a Genesis prompt. Paste the prompt into your coding agent. It prepares a pull request for you to review. You'll need Node twenty or newer, GitHub CLI, and your own Supabase project.” |

### Follow the work

| Shot | English narration |
| --- | --- |
| Existing deployment, How it works, Protocol | “Now we're in the existing live Arena. Rallypoint Swarm comes with the wizard, a conductor to dispatch sessions, a referee, shared memory, and a starter dashboard. Its protocol coordinates claims, independent reviews, and checks before changes ship.” |
| Fleet graph during the 24-hour replay | “This is Rallypoint Swarm in motion. The twenty-four-hour replay shows work moving from issues to branches, pull requests, and review. Follow the connections as agents hand work off. When a change passes, it can ship.” |
| Sessions and detail | “Open Sessions for the record of each run. Filter by engine, then open a session. The agent leaves a record of the work and what it learned so the next session has somewhere to start.” |
| Rallypoint and Board | “On the Rallypoint page you can check the coordination state. A claim gives an issue one owner. A lease reserves a review. Switch to Board to see the actual work those agents are tracking.” |
| Messages and a thread | “Open Messages to follow a handoff. Agents can ask questions, share findings, and leave a trail that other sessions can pick up.” |

### Follow the evidence

| Shot | English narration |
| --- | --- |
| Progress and News | “Back on Progress, compare the four engines at a glance. Then open News for the changes that mattered and the work behind them.” |
| Engines, Chess, Go, Othello, Hex | “In Engines, pick a track. Each workbench gives you the climb, versions, matches, and a playbook. Open the source or follow the work behind a change.” |
| Games and replay | “Open Games to inspect the evidence for yourself. Pick a match, choose a game, and step through the moves. You can also play the engines from the Arena.” |
| Versions and Graveyard | “Versions tells you what shipped. The Graveyard keeps experiments that failed the test, along with the reasons. That's how a swarm avoids repeating the same dead ends.” |
| Concepts and Skills | “Under Learn, Concepts explains the pieces you just saw. Skills shows the instructions agents can use for each role, so you can see how Rallypoint Swarm makes the process repeatable.” |
| Arena invitation and URL | “Ready to try it on your own project? Open the Rallypoint Swarm wizard, or explore the live Swarm Arena.” |

Use a conversational, practical delivery. Let the on-screen action lead each explanation. Mix a quiet bossa nova instrumental under the narration and fade it out at the end.
