/* vA local learning launcher.
   This is deliberately separated from the reward editor: opening an editor
   must never start a game.  The launcher waits for local-shell's visible
   controls and uses their local-only route. */
(() => {
  async function waitForLauncher() {
    for (let i = 0; i < 80; i++) {
      if (typeof window.LocalTrainingLaunch === 'function') return window.LocalTrainingLaunch;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error('ローカルの開始処理を準備できませんでした。SOLO画面へ戻ってからもう一度実行してください');
  }
  window.LocalStartRL = async (mode, profileId, speed = 1, mods = [], firstTo = 1, controller = 'bot', engine = null) => {
    const profile = window.LocalBotLearning?.getProfile?.(profileId);
    if (!profile) throw Error('保存AIを選択してください');
    // v5.35 (user: 開幕謎に止まってた): the first game after start began while the outside AI's worker was still loading
    // (~11 s), and the BOT waited at the spawn. Load it before the game starts (a later game finds it loaded at once).
    if (engine && controller === 'bot') { try { await window.LocalExternalAI?.load?.(engine, 0); } catch (error) { console.warn(error); } }
    const launch = await waitForLauncher();
    const game = await launch({ mode, profileId, mods, firstTo, controller, engine });
    if (!game) throw Error('ローカルゲームを開始できませんでした');
    return attachRun(game, { mode, profileId, profile, controller, engine });
  };
  // v5.37 (user: QPduoで片方をAI片方をプレーヤーで / 外部AIもできるように): QP DUO, the player on the left and a BOT
  // partner on the right (a vA profile, or an outside AI with a vA profile driving the keys). The player's own board
  // gets no BOT and no learning observer.
  // v5.41 (user: bot同士のduo裏duoもできるように): main = { profileId, engine } makes the left board a BOT too
  window.LocalStartDuoAI = async (profileId, engine = null, mods = [], main = null) => {
    const profile = window.LocalBotLearning?.getProfile?.(profileId);
    if (!profile) throw Error('保存AIを選択してください');
    if (engine) { try { await window.LocalExternalAI?.load?.(engine, 0); } catch (error) { console.warn(error); } }
    const launch = await waitForLauncher();
    if (!main) return launch({ mode: 'qp-duo-ai', profileId, mods, firstTo: 1, controller: 'player', engine });
    const mp = window.LocalBotLearning?.getProfile?.(main.profileId);
    if (!mp) throw Error('保存AIを選択してください');
    if (main.engine) { try { await window.LocalExternalAI?.load?.(main.engine, 0); } catch (error) { console.warn(error); } }
    const game = await launch({ mode: 'qp-duo-ai', profileId: main.profileId, mods, firstTo: 1, controller: 'bot', engine: main.engine || null, duoAi: { profileId, engine } });
    if (!game) throw Error('ローカルゲームを開始できませんでした');
    return attachRun(game, { mode: 'qp', profileId: main.profileId, profile: mp, controller: 'bot', engine: main.engine || null });
  };
  window.LocalQPDuoAI = (ally, { profileId, engine } = {}) => {
    const profile = window.LocalBotLearning?.getProfile?.(profileId);
    if (!ally || !profile) return null;
    // v5.41: the partner uses its own engine copy (slot 1); a BOT main board on slot 0 shared one and stalled
    if (engine) { ally._aiSlot = 1; try { window.LocalExternalAI?.load?.(engine, 1)?.catch?.(() => {}); } catch {} }
    return attachRun(ally, { mode: 'qp-duo', profileId, profile, controller: 'bot', engine: engine || null });
  };
  // v5.32 (user: 40Lで1みのおいて止まった): native Retry (R) / AGAIN on 40 LINES・BLITZ makes a new game
  // object without the BOT driver. Re-attach the same BOT to it; a run started from the menus
  // (local-game-started) or leaving to the menus cancels this.
  let rerun = null;
  window.addEventListener('local-game-started', () => { if (rerun) rerun.cancel = true; });
  // v5.36 (user: プレーヤー側が全く動かしてないのに動いてる / 40Lのあれを追加したタイミング): a TL / CUSTOM / VS AI match
  // started within the 10 minutes took the player's board as the retried 40L game and attached Butter to it.
  // A two-board match cancels the watch, and only a solo 40 LINES / BLITZ game is ever taken.
  window.addEventListener('local-ai-match-start', () => { if (rerun) rerun.cancel = true; });
  const soloRun = g => g?.options?.mission_type !== 'mission_versus' && !/LEAGUE|VERSUS|CUSTOM/i.test(String(g?.options?.mission || '')) && !(window.LocalAIRoom?.games?.()?.length > 1);
  function watchRetry(old, run) {
    if (rerun) rerun.cancel = true;
    const w = rerun = { cancel: false }, t0 = Date.now();
    const tick = () => {
      if (w.cancel || rerun !== w || Date.now() - t0 > 10 * 60 * 1000) return;
      const g = window.OriginalReplay?.game?.();
      if (g && g !== old && !g._localAIPlayerName && g.isPlaying?.() && soloRun(g)) { rerun = null; try { attachRun(g, run); } catch (e) { try { probeLog('BOT 再接続: ' + e.message); } catch {} } return; }
      setTimeout(tick, 100);
    };
    setTimeout(tick, 100);
  }
  function attachRun(game, { mode, profileId, profile, controller, engine }) {
    // TL/CUSTOM is a two-board match, whose room runner has already
    // connected exactly the configured AI sides via the original drive().
    // Attaching again here would turn a human-side board into a BOT.
    if (mode === 'tl' || mode === 'custom') return game;
    // The third argument is the requested BOT PPS, not the playback multiplier.
    // local-shell.start() has already applied the user's game-speed selection.
    // Passing PPS into game.playbackSpeed() made an 8 PPS training BOT run the
    // entire game at 8x even with the game-speed control set to 1x.
    // Keep speed/pps separate; never overwrite the user's currently set rate.
    // An explicit game-speed change is handled by LocalNative.setGameSpeed().
    game._localAIProfileId = profileId;
    // v5.07 (user: 外部AIもQPできる様に): an outside AI (ai-external.js) decides every placement;
    // the vA profile only drives the keys. Set before the driver attaches; no learning in that run.
    if (engine) { game._aiEngine = engine; game._aiExternalStats = null; }
    if(controller==='bot'){const name=engine?(/^va-tree/.test(engine)?'Butter':(window.LocalExternalAI?.label?.(engine)||engine)):profile.name;game._localAIPlayerName=name;game.options.username=name;try{game.rehead?.()}catch{}/* v5.37: redraw the name under the board (40L showed the player's name) */try{window.LocalReplayLibrary?.trackBot?.(game)}catch{}}
    game._localLearningMode = profile.model.mode;
    window.LocalAIRoom?.add(game);
    // A profile is stored as JSON, so create an isolated mutable learner for
    // this run and commit it only after a normal game end.  Previously this
    // launcher attached an observer only; no route was ever sent to the game.
    const learner = window.LocalBotLearning?.cloneLearner?.(profile.model);
    if (!learner) throw Error('選択AIの学習データを読み込めませんでした');
    const saved = snapshot => {
      try {
        window.LocalBotLearning.updateProfile(profileId, snapshot);
        window.LocalLearningToast?.show(`${profile.name} · 学習を保存`);
      } catch (error) { probeLog('AI学習保存: ' + error.message); }
    };
    if (controller === 'player') {
      // Human control is useful for the TL/CUSTOM training route.  The same
      // selected profile is updated; no invisible BOT input is sent.
      window.LocalBotLearning?.attachProfileHuman?.(game, learner, saved);
    } else {
      if(typeof window.LocalLiveBot?.attach!=='function')throw Error('BOT操作器を読み込めませんでした。Tabの描画診断で素材エラーを確認してください');
      const driver=window.LocalLiveBot.attach(game, profile, learner);
      if(!driver)throw Error('BOT操作器を開始できませんでした');
      if(profile.training&&!engine) window.LocalBotLearning?.attachSelfplay?.(game, learner, saved);
      // The native pre-countdown can finish before the first piece event on
      // some builds.  Begin explicitly; the driver also keeps its own
      // lightweight retry poll until the board becomes playable.
      driver.begin?.();
    }
    game.on?.('end', 'local-ai-room-remove', () => window.LocalAIRoom?.remove(game));
    // v5.37 (user: 40Lとかはプレーヤーの名前になっていた): the results footer says "played by <you>"; a BOT run shows the BOT's name
    if (controller === 'bot' && game._localAIPlayerName) game.on?.('end', 'local-bot-footer', () => { const nm = game._localAIPlayerName, t0 = Date.now();
      const fix = () => { const a = document.querySelector('#footer_text .tetra_pop'); if (a && a.textContent !== nm.toUpperCase()) { a.textContent = nm.toUpperCase(); a.removeAttribute('data-username'); } if (Date.now() - t0 < 8000) setTimeout(fix, 250); };
      fix(); });
    if (controller === 'bot' && (mode === '40l' || mode === 'blitz')) game.on?.('end', 'local-bot-retry', () => watchRetry(game, { mode, profileId, profile, controller, engine }));
    return game;
  }
})();
