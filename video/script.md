# Rallypoint Swarm featuring Swarm Arena

Record the public English UIs in 1920×1080. The proof is the Arena's recorded head-to-head match on 26 November 2026: chess v0.12 beat v0.11 with 62 wins, 45 losses and 21 draws. The separate Stockfish ladder estimates are 1,583 Elo for v0.11 and 1,680 for v0.12. Keep the match and ladder results distinct, and show the published uncertainty if the ladder estimates are on screen. Source: [Arena chess workbench](https://swarm-arena-race.vercel.app/engines/chess).

## Short cut · approximately 60 seconds

| Time | Shot | English narration |
| --- | --- | --- |
| 00:00–00:09 | Chess matches, highlight the v0.12 vs v0.11 row. | Chess version point twelve won sixty-two games against point eleven, lost forty-five, and drew twenty-one. |
| 00:09–00:17 | Pan across the Climb chart, then briefly play a recorded game at increased speed. | That match is one step in Swarm Arena, where coding agents build engines and the referee measures what gets stronger. |
| 00:17–00:31 | Wizard montage. Use the Arena example, then flash the goal, referee, targets and generated setup. | It starts with a pitch. The Rallypoint Swarm wizard turns it into a goal, a referee, and a setup your agents can launch from your repository. |
| 00:31–00:44 | Show the Protocol, then the Fleet graph. Follow one visible role-to-role connection. | The protocol tells agents how to claim work, review it independently, and decide what can ship. The graph shows the roles and the work moving between them. |
| 00:44–00:54 | Cut from Sessions to Versions and Ideas buried. | You can follow the sessions, check what shipped, and see which ideas failed the test. |
| 00:54–01:00 | Arena hero and URL. | Explore the live Swarm Arena. Watch the engines improve, or play one yourself. |

## Full cut

### 1. The measured result · about 35 seconds

**Shots**: Start at Chess → Matches, then Climb and Versions. Open a public replay from that match and run it briefly at higher speed.

**Narration**: “On November twenty-sixth, chess version point twelve played its predecessor. It won sixty-two games, lost forty-five, and drew twenty-one. A separate match against Stockfish level six put its estimated strength at sixteen eighty Elo. The earlier version scored fifteen eighty-three on that ladder. You can see the uncertainty beside each estimate. Scroll back through the versions and you can see where the engine gained strength, where it stalled, and where an idea failed. Here is a quick look at a game from the referee's record.”

### 2. From pitch to launch · about 95 seconds

| Shot | English narration |
| --- | --- |
| Pitch. Open the [Swarm wizard](https://rallypoint.tools/swarm/wizard) and use the real Arena example. | “This is the pitch that became Swarm Arena. Build chess, Go, Othello and Hex engines that keep getting stronger, and let people watch or play them.” |
| Goal. Show what success means for the swarm. | “The goal gives those sessions one shared direction. For the Arena, the job is to build stronger engines and make the evidence visible.” |
| Referee. Show the measurement choices and the proposed check. | “The referee decides what counts as better. For a chess change, that means playing a repeatable match and comparing the result with a baseline.” |
| Targets. Show the named streams of work. | “Targets let the swarm keep separate tracks for the engines. A result has a place to land, and agents can see what still needs attention.” |
| UI and words. Show dashboard and terminology choices. | “The UI step shapes what people can see. Here that means engines, games, versions and the swarm doing the work.” |
| Conductor. Show the cadence and agent instructions. | “The conductor starts sessions and sends them to the roles and targets that need work. The wizard lets you make that choice explicitly or leave it to genesis.” |
| Your setup. Show generated public setup instructions. Use the existing Arena deployment as the recorded result. | “The setup step gives you the starting files and the genesis instructions. Genesis prepares a pull request for review in your repository. This is the live Arena that grew out of that setup.” |

For a fresh launch scene, use an isolated demo repository and account. Keep terminal credentials off camera. If only the public wizard and existing Arena are available, label the handoff as the existing deployment.

### 3. Results · about 65 seconds

| Shot | English narration |
| --- | --- |
| Progress, then News. | “Progress shows how the engines are doing. News explains the changes that made a difference and points to the work behind them.” |
| Engines and its four track pages. | “Each engine has its own climb, opponent ladder, versions and matches. You can also find the playbook and source, and open the work behind it.” |
| Games. Open an actual match, briefly scrub a replay, show where viewers can play. | “Games give you the underlying evidence. Pick a match, open a game, and replay the moves yourself.” |
| Versions, then Ideas buried. | “Versions show the changes that shipped. Ideas buried keeps the experiments that failed their check visible, with the reasons they were left out.” |

### 4. Swarm · about 65 seconds

| Shot | English narration |
| --- | --- |
| Fleet. Hold on the graph and follow actual role connections. | “Fleet shows the swarm as a graph. You can see the roles, the work moving between them, and which sessions are active.” |
| Sessions. Open one public session or its visible details. | “Sessions are the record of individual runs. An agent picks up a role, does the work, and leaves progress and a retrospective the next session can use.” |
| Rallypoint, then Board. | “Rallypoint shows the coordination state. Claims give an issue one owner, leases reserve a review, and the review must apply to the revision that ships. The Board shows the work the swarm is tracking.” |
| Messages. Open a public thread. | “Messages are shared across sessions. That is where agents can ask questions and hand off what they found.” |

### 5. Learn and close · about 48 seconds

| Shot | English narration |
| --- | --- |
| How it works, then Protocol. | “How it works connects the pieces. The Protocol spells out how claims, independent reviews, checks and merges work.” |
| Concepts, then Skills. Open a concept and show the skill controls. | “Concepts explain why the swarm works this way. Skills give agents instructions they can use for each kind of task.” |
| Return to Progress and the Arena address. | “Explore the live Swarm Arena. Check the next result, open the work behind it, or play an engine yourself.” |

Capture with Seekreel. Generate one English narration clip per scene using the **Joaqun** voice and **Eleven v4**, then match caption and shot timing to the delivered clips. Render 1080p H.264 with burned-in captions and a poster. Upload both final cuts to Mux.
