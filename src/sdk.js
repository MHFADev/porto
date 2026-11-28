/**
 * Fault-Tolerant CrazyGames HTML5 SDK v3 Bridge
 * Safe on localhost (environment === 'disabled'), handles AdBlock, audio mute, and lifecycle hooks.
 */
export class CrazyGamesBridge {
  constructor({ onPause, onResume, onMuteAudio, onRestoreAudio } = {}) {
    this.sdk = null;
    this.enabled = false;
    this.hasAdblock = false;
    this.isGameplayActive = false;
    this.callbacks = {
      onPause: onPause || (() => {}),
      onResume: onResume || (() => {}),
      onMuteAudio: onMuteAudio || (() => {}),
      onRestoreAudio: onRestoreAudio || (() => {}),
    };
  }

  async init() {
    try {
      const cg = window.CrazyGames?.SDK;
      if (!cg) {
        console.info('[CrazyGamesBridge] SDK script not detected; running in standalone mode.');
        return false;
      }
      await cg.init();
      if (cg.environment === 'disabled') {
        console.info('[CrazyGamesBridge] SDK environment is disabled (local/dev); running safe mock.');
        return false;
      }
      this.sdk = cg;
      this.enabled = true;
      // CrazyGames QA forbids external links: hide every off-platform
      // link (donate buttons) while running on CrazyGames. The same
      // build keeps them on the standalone site.
      document.body.classList.add('on-crazygames');

      try {
        this.hasAdblock = await this.sdk.ad.hasAdblock();
      } catch {
        this.hasAdblock = false;
      }
      return true;
    } catch (err) {
      console.warn('[CrazyGamesBridge] SDK init failed safely:', err);
      this.enabled = false;
      return false;
    }
  }

  loadingStart() {
    if (!this.enabled) return;
    try {
      this.sdk.game.loadingStart();
    } catch {}
  }

  loadingStop() {
    if (!this.enabled) return;
    try {
      this.sdk.game.loadingStop();
    } catch {}
  }

  gameplayStart() {
    if (this.isGameplayActive) return;
    this.isGameplayActive = true;
    if (!this.enabled) return;
    try {
      this.sdk.game.gameplayStart();
    } catch {}
  }

  gameplayStop() {
    if (!this.isGameplayActive) return;
    this.isGameplayActive = false;
    if (!this.enabled) return;
    try {
      this.sdk.game.gameplayStop();
    } catch {}
  }

  happytime() {
    if (!this.enabled) return;
    try {
      this.sdk.game.happytime();
    } catch {}
  }

  showMidgameAd(onComplete = () => {}) {
    if (!this.enabled) {
      onComplete();
      return;
    }
    const wasPlaying = this.isGameplayActive;
    try {
      this.sdk.ad.requestAd('midgame', {
        adStarted: () => {
          this.gameplayStop();
          this.callbacks.onPause();
          this.callbacks.onMuteAudio();
        },
        adFinished: () => {
          this.callbacks.onRestoreAudio();
          this.callbacks.onResume();
          if (wasPlaying) this.gameplayStart();
          onComplete();
        },
        adError: () => {
          this.callbacks.onRestoreAudio();
          this.callbacks.onResume();
          if (wasPlaying) this.gameplayStart();
          onComplete();
        },
      });
    } catch {
      onComplete();
    }
  }

  showRewardedAd({ onReward, onDismiss } = {}) {
    if (!this.enabled || this.hasAdblock) {
      if (onDismiss) onDismiss();
      return;
    }
    const wasPlaying = this.isGameplayActive;
    try {
      this.sdk.ad.requestAd('rewarded', {
        adStarted: () => {
          this.gameplayStop();
          this.callbacks.onPause();
          this.callbacks.onMuteAudio();
        },
        adFinished: () => {
          this.callbacks.onRestoreAudio();
          this.callbacks.onResume();
          if (wasPlaying) this.gameplayStart();
          if (onReward) onReward();
        },
        adError: () => {
          this.callbacks.onRestoreAudio();
          this.callbacks.onResume();
          if (wasPlaying) this.gameplayStart();
          if (onDismiss) onDismiss();
        },
      });
    } catch {
      if (onDismiss) onDismiss();
    }
  }
}
