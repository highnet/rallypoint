# Changelog

## [0.19.0](https://github.com/highnet/rallypoint/compare/rallypoint-v0.18.0...rallypoint-v0.19.0) (2026-12-16)


### Features

* add Rallypoint Flow and shared delivery components ([1ebbd86](https://github.com/highnet/rallypoint/commit/1ebbd862823e9c5fce35984c0864022926d4b880))
* scope Flow checks to the files a pull request changed ([989f3d1](https://github.com/highnet/rallypoint/commit/989f3d1604b90c98725116655600d86bb6d16068))


### Bug Fixes

* clarify independent flow reviewer lineage ([adf6475](https://github.com/highnet/rallypoint/commit/adf6475f940a531a568f02e86287858331a382cf))
* fail safe on line breaks in paths and on Flow script changes ([fb83ec5](https://github.com/highnet/rallypoint/commit/fb83ec59e4dc09813ace147188ff3c6e7f868f09))
* **flow:** preserve leading whitespace in scoped diffs ([2ea3da4](https://github.com/highnet/rallypoint/commit/2ea3da4ddf7952691ee20fea59acf4b4831adf9c))
* honor carried review verdicts in flow ([b61c6e0](https://github.com/highnet/rallypoint/commit/b61c6e0f39e72234f53f2b0f5e808365514a605a))
* include review helper in flow installs ([7ad43d8](https://github.com/highnet/rallypoint/commit/7ad43d8f37cc27531970e7f029fd1af8eb0f5b18))
* preserve concurrent claim branch state ([c22ecf5](https://github.com/highnet/rallypoint/commit/c22ecf55b07567bc6d2fda9a0b15ea6326ff5e80))
* ship protocol declarations for strict TypeScript dashboards ([43c72ba](https://github.com/highnet/rallypoint/commit/43c72ba2e7306b019a8eb2eb9b2a656bf30c4da4))
* start claim branches at current integration tip ([b8d2a1f](https://github.com/highnet/rallypoint/commit/b8d2a1f2dc41de5d7b0775ed0f1de47b2e258254))

## [0.18.0](https://github.com/highnet/rallypoint/compare/rallypoint-v0.17.1...rallypoint-v0.18.0) (2026-12-11)


### Features

* reserve ordered identifiers at claim time so parallel PRs cannot collide ([#159](https://github.com/highnet/rallypoint/issues/159)) ([4f53bca](https://github.com/highnet/rallypoint/commit/4f53bca689dd7a5920252010f660d4c2f62ce5dd))
* show Rallypoint workflow as a Kanban board ([f8c32dd](https://github.com/highnet/rallypoint/commit/f8c32dde9b1ca144bc7c5376cc4458e259be72d7))
* **swarm:** AI-written news about milestones ([58d3d34](https://github.com/highnet/rallypoint/commit/58d3d341e60c5d29fc4ee78137fef864abf1fe05))
* **swarm:** AI-written news about milestones ([e0155bb](https://github.com/highnet/rallypoint/commit/e0155bbaa62b79ed6536de74fc7c935bf6b8a68e))
* unblock dependents automatically when a blocker closes ([#154](https://github.com/highnet/rallypoint/issues/154)) ([2f0eade](https://github.com/highnet/rallypoint/commit/2f0eade05787b7e68a172304d8ad384c869727e4))
* verify the merge with the current integration tip before merging ([#158](https://github.com/highnet/rallypoint/issues/158)) ([268f693](https://github.com/highnet/rallypoint/commit/268f693436dcfac2ec44848ba27853f89005f16f))


### Bug Fixes

* keep GitHub label text readable on Kanban cards ([a1630a9](https://github.com/highnet/rallypoint/commit/a1630a92ac0291c0c8d79249df3f02a02102a4c3))
* raise syncRequest maxBuffer so large GitHub responses parse ([#152](https://github.com/highnet/rallypoint/issues/152)) ([9d026a8](https://github.com/highnet/rallypoint/commit/9d026a8914c79e1aec0c1f8144a8ca7f8b227e55)), closes [#151](https://github.com/highnet/rallypoint/issues/151)
* **swarm-ui:** story renderer passes noUncheckedIndexedAccess ([c9b8844](https://github.com/highnet/rallypoint/commit/c9b884472a3501e50380903396dae5f2af55f686))

## [0.17.1](https://github.com/highnet/rallypoint/compare/rallypoint-v0.17.0...rallypoint-v0.17.1) (2026-12-01)


### Bug Fixes

* **swarm:** port downstream Codex auth, referee and checkout fixes ([#146](https://github.com/highnet/rallypoint/issues/146)) ([f9c995d](https://github.com/highnet/rallypoint/commit/f9c995d97484f69d52d2041cd633770023da82b1))

## [0.17.0](https://github.com/highnet/rallypoint/compare/rallypoint-v0.16.2...rallypoint-v0.17.0) (2026-12-01)


### Features

* **swarm:** conductor and orchestrator dispatch role subagents by default ([#145](https://github.com/highnet/rallypoint/issues/145)) ([96abcbc](https://github.com/highnet/rallypoint/commit/96abcbc3b159b51ca7ea07fc1b990f2ecce908d7))


### Bug Fixes

* **swarm-ui:** separate repository skills from protocol ([#143](https://github.com/highnet/rallypoint/issues/143)) ([bd803a4](https://github.com/highnet/rallypoint/commit/bd803a462afc9bd600e3bdd66c0fb948208b1c1e))

## [0.16.2](https://github.com/highnet/rallypoint/compare/rallypoint-v0.16.1...rallypoint-v0.16.2) (2026-11-30)


### Bug Fixes

* stabilize delegated Swarm setup and release smoke ([#141](https://github.com/highnet/rallypoint/issues/141)) ([6072bf5](https://github.com/highnet/rallypoint/commit/6072bf5b237c9b38ebe53f5cf526dd4e5ebd2e45))

## [0.16.1](https://github.com/highnet/rallypoint/compare/rallypoint-v0.16.0...rallypoint-v0.16.1) (2026-11-30)


### Bug Fixes

* address recurring Swarm runtime and validation blockers ([#140](https://github.com/highnet/rallypoint/issues/140)) ([8739ab9](https://github.com/highnet/rallypoint/commit/8739ab96de808834a37e8e7bb212365b76083dcc))
* **loop:** allow fresh author-dispatched review ([#134](https://github.com/highnet/rallypoint/issues/134)) ([2abfc0d](https://github.com/highnet/rallypoint/commit/2abfc0d9010d132a206c8b60018a973ecb639534))
* **swarm:** exclude human holds from finish-first queues ([#138](https://github.com/highnet/rallypoint/issues/138)) ([61ead23](https://github.com/highnet/rallypoint/commit/61ead235b84eefa11b084942505f07f026e7621e))
* **swarm:** keep dispatching through item-level holds ([#137](https://github.com/highnet/rallypoint/issues/137)) ([2202303](https://github.com/highnet/rallypoint/commit/2202303d525cdf877e7e424cd3494fe0538d0169))

## [0.16.0](https://github.com/highnet/rallypoint/compare/rallypoint-v0.15.3...rallypoint-v0.16.0) (2026-11-30)


### Features

* add a Swarm Protocol loop prompt builder ([#129](https://github.com/highnet/rallypoint/issues/129)) ([56d1a50](https://github.com/highnet/rallypoint/commit/56d1a5056a182efc32088ae913fc7d9a81ffce2f))
* support operator-selected Swarm role subagents ([#131](https://github.com/highnet/rallypoint/issues/131)) ([0a98cfe](https://github.com/highnet/rallypoint/commit/0a98cfeec334122747485400fe67f9a2cc285851))


### Bug Fixes

* **swarm:** apply concurrency per spawning agent ([#132](https://github.com/highnet/rallypoint/issues/132)) ([d1a9919](https://github.com/highnet/rallypoint/commit/d1a99198b4308497b9478840acf5c8d82f1ffad9))

## [0.15.3](https://github.com/highnet/rallypoint/compare/rallypoint-v0.15.2...rallypoint-v0.15.3) (2026-11-30)


### Bug Fixes

* **swarm:** align empty states with route content ([84cb7f1](https://github.com/highnet/rallypoint/commit/84cb7f1b6652d302f8489ede52b5a51e3e35ee8c))
* **swarm:** center content across Swarm routes ([2a8c8bb](https://github.com/highnet/rallypoint/commit/2a8c8bbc47a3d78d13096bfc8f945ee1b77abdd8))
* **swarm:** center content across Swarm routes ([633d90e](https://github.com/highnet/rallypoint/commit/633d90eff461508636816050bdae898d21fed802))
* **swarm:** preserve vertical spacing while centering routes ([df26386](https://github.com/highnet/rallypoint/commit/df26386ac8ef1a5dad8881f54515c4dff39b2edc))

## [0.15.2](https://github.com/highnet/rallypoint/compare/rallypoint-v0.15.1...rallypoint-v0.15.2) (2026-11-30)


### Bug Fixes

* **swarm:** align the Fleet graph with page content ([f17242f](https://github.com/highnet/rallypoint/commit/f17242f51bf9240f35d1f1213406754cb641a33b))
* **swarm:** align the Fleet graph with page content ([838f8a5](https://github.com/highnet/rallypoint/commit/838f8a5c2ab5d7ba1729a43884571db10bd1663a))

## [0.15.1](https://github.com/highnet/rallypoint/compare/rallypoint-v0.15.0...rallypoint-v0.15.1) (2026-11-30)


### Bug Fixes

* **swarm-ui:** align the streamed loading fallback with the content gutter ([5b75547](https://github.com/highnet/rallypoint/commit/5b7554720d80db5c1140b2ff6cb396aae8c78150))
* **swarm-ui:** defer header session expiry until request time ([5870a57](https://github.com/highnet/rallypoint/commit/5870a57a3fe45c8fcbdc862b69403a98ab494a6a))
* **swarm-ui:** expose Fleet graph controls and distinguish its credit link ([2cbb308](https://github.com/highnet/rallypoint/commit/2cbb3085990720f197cf7b2ebddec061dace5fb8))
* **swarm-ui:** preserve reader auth, loading spacing and graph accessibility ([de3b06d](https://github.com/highnet/rallypoint/commit/de3b06da5c908d7739fdeb30acc45d649b9aab09))

## [0.15.0](https://github.com/highnet/rallypoint/compare/rallypoint-v0.14.1...rallypoint-v0.15.0) (2026-11-30)


### Features

* **swarm-ui:** add copy-ready Skills prompts ([430f287](https://github.com/highnet/rallypoint/commit/430f287f4959953a390a9d69263cdb30b5aa995b))
* **swarm-ui:** redesign the Learn routes ([0f682c9](https://github.com/highnet/rallypoint/commit/0f682c9c253871b956d68e4ff4b7dce217806cb6))
* **swarm-ui:** redesign the Results routes ([fa1ef6f](https://github.com/highnet/rallypoint/commit/fa1ef6f6711c9a6bbbb84e34567974f9af02ea42))
* **swarm-ui:** redesign the Swarm operations routes ([1e06c06](https://github.com/highnet/rallypoint/commit/1e06c068b81a8d2fe7791fc19ff8cdf4c3e98bd9))
* **swarm-ui:** redesign the Swarm operations routes ([717475b](https://github.com/highnet/rallypoint/commit/717475ba275d3d67a8407458c03cb9b3464ea342))
* **swarm-ui:** support project marks through the shared shell ([41ac7fb](https://github.com/highnet/rallypoint/commit/41ac7fb820f8c75ea3c5bc0f66d48e5177b6dd8c))


### Bug Fixes

* **swarm-ui:** keep legacy key parsing strict-type safe ([6b1033b](https://github.com/highnet/rallypoint/commit/6b1033b7817f9fabd68ff2637215dbb28e33a99a))

## [0.14.1](https://github.com/highnet/rallypoint/compare/rallypoint-v0.14.0...rallypoint-v0.14.1) (2026-11-30)


### Bug Fixes

* **swarm:** count live Fleet sessions independently ([ccf9c35](https://github.com/highnet/rallypoint/commit/ccf9c355ccaa367a93b601c2f7357b3394593fb1))
* **swarm:** count live Fleet sessions independently ([37cb6b5](https://github.com/highnet/rallypoint/commit/37cb6b54304cff315bb4e73e66a11e9b8a60941f))

## [0.14.0](https://github.com/highnet/rallypoint/compare/rallypoint-v0.13.0...rallypoint-v0.14.0) (2026-11-28)


### Features

* **swarm:** complete native runtime support and subagent independence ([dd752bb](https://github.com/highnet/rallypoint/commit/dd752bbbc89589ced48fd91329f061bdab6ddab3))
* **swarm:** complete native runtimes and subagent independence ([34e3fcb](https://github.com/highnet/rallypoint/commit/34e3fcbf4a2461b9f5516f0c687fbf119650dbbd))

## [0.13.0](https://github.com/highnet/rallypoint/compare/rallypoint-v0.12.0...rallypoint-v0.13.0) (2026-11-28)


### Features

* **swarm:** validate native Codex and Claude dispatch ([d514afc](https://github.com/highnet/rallypoint/commit/d514afc78e9b22e53234f367c110519f4d48263d))


### Bug Fixes

* **swarm-ui:** renew private reader sessions ([4bbcca4](https://github.com/highnet/rallypoint/commit/4bbcca422624c2e64c9d8268f8d90e02b2777306))
* **swarm:** record a dispatched session's role, target, issue and PR ([be4e719](https://github.com/highnet/rallypoint/commit/be4e7193fbd562c9903f12c691de641d36276ce8))
* **swarm:** support current Supabase API keys ([53de1d5](https://github.com/highnet/rallypoint/commit/53de1d52c87c4bbca54ab56d77d357ec771f5a01))

## [0.12.0](https://github.com/highnet/rallypoint/compare/rallypoint-v0.11.0...rallypoint-v0.12.0) (2026-11-28)


### Features

* **swarm-ui:** make the fleet easier to read ([eec9d72](https://github.com/highnet/rallypoint/commit/eec9d729f56be8fe362b4e90d3222530da5b8907))
* **swarm-ui:** make the fleet easier to read ([a6e6c14](https://github.com/highnet/rallypoint/commit/a6e6c14b8bb247b52f43633431c130be666dc5f6))
* **swarm:** dispatch local Claude Code and Codex roles ([cee5c4f](https://github.com/highnet/rallypoint/commit/cee5c4fc73bfebac20a0ac440217a83e9473f170))
* **swarm:** dispatch local Claude Code and Codex roles ([9f47787](https://github.com/highnet/rallypoint/commit/9f47787c8595ca598ee903a39752e049c6feb008))


### Bug Fixes

* **swarm-ui:** address fleet review findings ([7a312d2](https://github.com/highnet/rallypoint/commit/7a312d20e04d9c89feaaa90cdb9d20265cd0f20d))
* **swarm:** address heartbeat review findings ([60db3df](https://github.com/highnet/rallypoint/commit/60db3dfc6a3555abeb9835bd61178e0fad990905))
* **swarm:** expire silent sessions after ten minutes ([dcf5ebe](https://github.com/highnet/rallypoint/commit/dcf5ebe8a96e8cf42b9ef1ed780a872f600546ee))
* **swarm:** expire silent sessions after ten minutes ([bba8069](https://github.com/highnet/rallypoint/commit/bba8069a6367f9815d31dfe6d9d48ab958428823))
* **swarm:** run Claude unattended and report child exit codes ([7fc9170](https://github.com/highnet/rallypoint/commit/7fc9170aeb5a9509667240f175b1eff3e4ff9774))

## [0.11.0](https://github.com/highnet/rallypoint/compare/rallypoint-v0.10.1...rallypoint-v0.11.0) (2026-11-27)


### Features

* **swarm:** dispatch roles as Codex Cloud tasks ([c1f92a6](https://github.com/highnet/rallypoint/commit/c1f92a6f9036859709bcf8de849d87e861844900))
* **swarm:** dispatch roles as Codex Cloud tasks ([07b3031](https://github.com/highnet/rallypoint/commit/07b30313590ae151e4f2177b10b1590a54f1629b))


### Bug Fixes

* **swarm:** bound and retry Codex Cloud status polling ([b21b9ec](https://github.com/highnet/rallypoint/commit/b21b9ec023380b9464663bf58c4a54041c46819e))

## [0.10.1](https://github.com/highnet/rallypoint/compare/rallypoint-v0.10.0...rallypoint-v0.10.1) (2026-11-27)


### Bug Fixes

* **swarm-ui:** show one header badge, Live while a session works and Idle otherwise ([fb0eb83](https://github.com/highnet/rallypoint/commit/fb0eb83a6bf2d4c0ed953332a4a8613a56d5ad9d))
* **swarm-ui:** show one header badge, Live while a session works and Idle otherwise ([81cf59e](https://github.com/highnet/rallypoint/commit/81cf59e6172760e3391c26722edc7067b4e3bda4))

## [0.10.0](https://github.com/highnet/rallypoint/compare/rallypoint-v0.9.0...rallypoint-v0.10.0) (2026-11-27)


### Features

* **swarm-ui:** animated fleet graph with replay on /swarm/fleet ([56fbfda](https://github.com/highnet/rallypoint/commit/56fbfda56910b1f23d2cdddcaee390fae736d5ad))
* **swarm-ui:** animated fleet graph with replay on /swarm/fleet ([e125eda](https://github.com/highnet/rallypoint/commit/e125edad8af37dd909d44b20ecb6f6f25b4f43c5))
* **swarm-ui:** copy buttons on prompts, commands and skill files ([f5f76f2](https://github.com/highnet/rallypoint/commit/f5f76f210336b7928d21d46f6f54a52df4d9e585))
* **swarm-ui:** copy buttons on prompts, commands and skill files ([25ff0bd](https://github.com/highnet/rallypoint/commit/25ff0bd2beb87cdfc6fa7724c8f7aa2b5d493a7a))
* **swarm-ui:** draw each fleet-graph agent as its own animal ([32813cb](https://github.com/highnet/rallypoint/commit/32813cb14613cb9f667087173dfeb6781d515864))
* **swarm-ui:** draw each fleet-graph agent as its own animal ([158ac78](https://github.com/highnet/rallypoint/commit/158ac780c29715ae733f4a5d72fdaa7bc5ae01bb))
* **swarm-ui:** make /swarm/messages a threaded message board ([bb0c7c5](https://github.com/highnet/rallypoint/commit/bb0c7c5500d20411452c9dae79af062eddddcb6b))
* **swarm-ui:** make /swarm/messages a threaded message board ([38801ed](https://github.com/highnet/rallypoint/commit/38801ed28370d4ec4a2824cd9d02755edbbff2fb))
* **swarm:** update the dashboard live through Supabase Realtime by default ([54c637a](https://github.com/highnet/rallypoint/commit/54c637a1de7b645dadc07bfc4c6506bbb7ef8408))
* **swarm:** update the dashboard live through Supabase Realtime by default ([cd8d681](https://github.com/highnet/rallypoint/commit/cd8d681d36f2e366cdde49d6e820213f4dc62155))


### Bug Fixes

* **cli:** refuse an empty secret under swarm connect --no-db ([aeae433](https://github.com/highnet/rallypoint/commit/aeae433b8b95e3b17244846b18dfc9bf74f39452))
* **loop:** give emulated git-data commits an identity, and pass the manifest check on Windows ([d5d25dc](https://github.com/highnet/rallypoint/commit/d5d25dc612c1aae363ee3ca0a66d014ca3b3dec3))
* **loop:** reach GitHub over REST in Claude Code cloud sessions ([34c1d02](https://github.com/highnet/rallypoint/commit/34c1d0271fb6319c89149b16ce8010a3ee801fdb))
* **loop:** resolve the fetch-once runner path with fileURLToPath ([922cc98](https://github.com/highnet/rallypoint/commit/922cc9801309c9cb2966645f575161e54dbdf877))
* **loop:** run Rallypoint and Swarm inside Claude Code cloud sessions ([8e82231](https://github.com/highnet/rallypoint/commit/8e82231bab65c844b27afc755328ba5809ead733))
* **loop:** write claims and leases with git push where git-data writes are refused ([d1d2031](https://github.com/highnet/rallypoint/commit/d1d203108a547402aecf05fe687dc539fb5ad31f))
* make swarm setup work in a brand-new repository ([5a156ff](https://github.com/highnet/rallypoint/commit/5a156ffa04a84a67ea10a1e28f0a6fabf1f4cf7b))
* make swarm setup work in a brand-new repository ([82f8bff](https://github.com/highnet/rallypoint/commit/82f8bffe52e975946881b42829b2c570adedfbb3))
* ship the fetch-once runner the gh-less API transport executes ([08396a7](https://github.com/highnet/rallypoint/commit/08396a7a38185a32985f82dbd246fe904ab475c9))
* ship the fetch-once runner the gh-less API transport executes ([55a5d25](https://github.com/highnet/rallypoint/commit/55a5d251441f6abbf6c7575c094e4142f4f19794))
* **swarm-ui:** add globe and home nav icons for links out of the dashboard ([994a259](https://github.com/highnet/rallypoint/commit/994a259ca61d8b768a2e62993de5618c24bc5334))
* **swarm-ui:** build and navigate under Next.js 16 Cache Components ([c751a8a](https://github.com/highnet/rallypoint/commit/c751a8af8ea78ac5d1f20029523c87b6ca4b4c94))
* **swarm-ui:** build and navigate under Next.js 16 Cache Components ([48c0cd8](https://github.com/highnet/rallypoint/commit/48c0cd8f87075026cfdfd66179c20467af5e8214)), closes [#70](https://github.com/highnet/rallypoint/issues/70)
* **swarm-ui:** compile the message board under the dashboard's strict tsconfig ([24b3da7](https://github.com/highnet/rallypoint/commit/24b3da7d6f17a7cab88ac141e5fdb70710b3ac44))
* **swarm-ui:** count the fleet on the overview's Right now band ([7e727f3](https://github.com/highnet/rallypoint/commit/7e727f399b655b901c670de863e3ed7bcec28680))
* **swarm-ui:** count the fleet on the overview's Right now band ([ebcbc67](https://github.com/highnet/rallypoint/commit/ebcbc67b9199a37fad689c354cfc8bae3e9ec36d))
* **swarm-ui:** drop force-dynamic from the message thread page ([1f8b95a](https://github.com/highnet/rallypoint/commit/1f8b95a3f2cafbafb6aa2f43f3291be08d79e82b))
* **swarm-ui:** give project nav entries real icons instead of a dot ([62831ea](https://github.com/highnet/rallypoint/commit/62831ea88b8cae982a38010f2365b1645d93ab54))
* **swarm-ui:** give project nav entries real icons instead of a dot ([5974ed2](https://github.com/highnet/rallypoint/commit/5974ed2aea564c1f53c18eee858e4a8023376e0e))
* **swarm-ui:** give the message thread's reply command a copy button ([d68be44](https://github.com/highnet/rallypoint/commit/d68be4432a0b517173172d1d6062e89fdf219b59))
* **swarm-ui:** keep the main column's padding when a hidden overview stays mounted ([1057aee](https://github.com/highnet/rallypoint/commit/1057aee37ebe392b557b9c3e7cb030dc3157f16b))
* **swarm-ui:** keep the main column's padding when a hidden overview stays mounted ([1605322](https://github.com/highnet/rallypoint/commit/1605322a12497ba6677e904cc7bb17d500fb3741))
* **swarm-ui:** make setup and error banners say exactly what to do ([5c5f897](https://github.com/highnet/rallypoint/commit/5c5f89756dc2877dffb9ff7527ff243daa0197c8))
* **swarm-ui:** make setup and error banners say exactly what to do ([57abce0](https://github.com/highnet/rallypoint/commit/57abce0be64e59354b8690df9d2a45f326565c4e))
* **swarm-ui:** ship guidance.ts in both UI items ([7e08afb](https://github.com/highnet/rallypoint/commit/7e08afbc62b6831cf78a165d5641f7d8c02a568f))
* **swarm-ui:** type swarm_fleet rows as the view returns them ([1bd4872](https://github.com/highnet/rallypoint/commit/1bd48726e72589da69cab136c165f1de0f43dff2))
* **swarm:** pin search_path on swarm_realtime_wanted and hold live updates during a fleet replay ([ce1166d](https://github.com/highnet/rallypoint/commit/ce1166d74b3868f7e6130fc0242d80dbbf33ac07))

## [0.9.0](https://github.com/highnet/rallypoint/compare/rallypoint-v0.8.0...rallypoint-v0.9.0) (2026-11-25)


### Features

* **swarm-ui:** give the dashboard a results-site overview out of the box ([#67](https://github.com/highnet/rallypoint/issues/67)) ([1885b51](https://github.com/highnet/rallypoint/commit/1885b5133a85083e2526d0bca707bfe42120acea))

## [0.8.0](https://github.com/highnet/rallypoint/compare/rallypoint-v0.7.0...rallypoint-v0.8.0) (2026-11-25)


### Features

* **cli:** add swarm connect; fix init labels, empty repos and plan labels ([#64](https://github.com/highnet/rallypoint/issues/64)) ([658049b](https://github.com/highnet/rallypoint/commit/658049b5eb276ee4b2ccf40027577c4d2cf59c3e))

## [0.7.0](https://github.com/highnet/rallypoint/compare/rallypoint-v0.6.0...rallypoint-v0.7.0) (2026-11-25)


### Features

* **site:** the orchestrator's fleet, vanilla prompts, Arena screenshots, easier wizard ([#62](https://github.com/highnet/rallypoint/issues/62)) ([d6efa03](https://github.com/highnet/rallypoint/commit/d6efa0370fbae9af0ef3757613313ea6cecc5ff8))
* **swarm:** genesis interviews the operator with interview-me and initializes Impeccable ([#63](https://github.com/highnet/rallypoint/issues/63)) ([42e03fb](https://github.com/highnet/rallypoint/commit/42e03fbc4fbaf681d650844a32b82b6ca2d6dbc3))


### Bug Fixes

* **cli:** point package metadata at highnet/rallypoint so npm provenance verifies ([#60](https://github.com/highnet/rallypoint/issues/60)) ([20c4dc9](https://github.com/highnet/rallypoint/commit/20c4dc9a0ee1241d2c9ce45df8afa04910d5ceb0))

## [0.6.0](https://github.com/highnet/rallypoint/compare/rallypoint-v0.5.0...rallypoint-v0.6.0) (2026-11-25)


### Features

* Rallypoint Swarm, the next tier of Rallypoint ([#57](https://github.com/highnet/rallypoint/issues/57)) ([e4d9274](https://github.com/highnet/rallypoint/commit/e4d92744e30d12052c070abeeb642958fc30e9e8))

## [0.5.0](https://github.com/highnet/rallypoint/compare/rallypoint-v0.4.0...rallypoint-v0.5.0) (2026-10-28)


### Features

* add an improver role that tunes the loop on measured results ([1558e96](https://github.com/highnet/rallypoint/commit/1558e9626672d57cf3f9a17c0b14d52476ae9abe))
* make Rallypoint a self-improving graph with an improver role ([c8b22d8](https://github.com/highnet/rallypoint/commit/c8b22d848a9f70904973fcee3517340ea567b33b))

## [0.4.0](https://github.com/highnet/rallypoint/compare/rallypoint-v0.3.0...rallypoint-v0.4.0) (2026-08-11)


### Features

* automate CLI releases with release-please and enforce conventional commits ([5a76729](https://github.com/highnet/rallypoint/commit/5a76729a80a4a77c10af41eb2bfb07ff8fef6e2a))
* launch first-party CLI and campaign experience ([bae0ca7](https://github.com/highnet/rallypoint/commit/bae0ca7e7c724ee3779556421894cb44cc45f90f))
* **registry:** ship the full loop protocol and adopt the hold-label model ([f4d3d75](https://github.com/highnet/rallypoint/commit/f4d3d750a6b4aa77fb656182edd5ee970da586d8))
* **site:** add the merger to the bestiary and ship the 0.4.0 registry ([a0716a9](https://github.com/highnet/rallypoint/commit/a0716a97578aee97af85eeca54042c0bf32098a4))
