// UI Manager for handling game interface elements
import SettingsDialog from './SettingsDialog.js';
import MineGuide from '../core/levels/document/MineGuide.js';
import createMissionSelect from './MissionSelect.js';
import createUserLevels from './UserLevels.js';
import { inviteLink, officialServer, parseInvite } from './OnlineLobby.js';
import UserLevelLibrary from '../core/UserLevelLibrary.js';
import UserCampaignLibrary from '../core/UserCampaignLibrary.js';
import { missionLabel } from './UserCampaigns.js';
import NavigationDisplay from './NavigationDisplay.js';
import { formatMissionTime } from '../core/CampaignProgress.js';
import openAccount, { accountButtonLabel } from './AccountPanel.js';
import { createGameServerApi } from '../net/GameServerApi.js';
import { DIFFICULTIES } from '../core/Difficulty.js';
import { keyLabel } from '../core/ControlBindings.js';
import CommsPanel from './CommsPanel.js';
import { MessageStack } from './MessageStack.js';
import { failureCause } from '../core/MissionDebrief.js';
import { meltdownSummary } from '../core/EscapeTension.js';
import NetPanel from './NetPanel.js';
import MissionLogPanel from './MissionLogPanel.js';
import { optionalSummary } from '../core/MissionStatus.js';
import { MEDAL_ICONS, MEDAL_LABELS } from '../core/MissionRating.js';
import { DailyRecords, dayKey } from '../core/DailyChallenge.js';
import { creditBreakdown, dailyBonus } from '../core/Hangar.js';
import Hangar from '../core/Hangar.js';
import openHangar from './HangarPanel.js';
import { createDeviceNotice } from './DeviceNotice.js';
import { createKey, installTheme, setKeyLabel, styleKey } from './Theme.js';

/** How long each attempt shows control hints in the bottom guide. */
const GUIDE_HINT_MS = 15000;

class UIManager {
  constructor(gameState, audioManager) {
    this.gameState = gameState;
    this.audioManager = audioManager;
    this.comms = new CommsPanel();
    /** Online network panel (F8). */
    this.netPanel = new NetPanel(() => /** @type {any} */ (this).game?.online ?? null);

    this.startScreen = null;
    this.transientElements = new Set();
    this.presentationTimers = new Set();
    /** Centre-screen notices share one column so they never draw over each other. */
    this.messages = new MessageStack({ schedule: (callback, delay) => this.presentationSchedule(callback, delay), onChange: () => this.renderMessages() });
    /** @type {HTMLElement | null} */ this.messageColumn = null;
    this.hudElements = {
      healthBar: null,
      scoreDisplay: null,
      gameOverDisplay: null,
    };

    this.initHUD();
    this.navigationDisplay = new NavigationDisplay();
  }

  initHUD() {
    console.log('Initializing HUD elements');

    try {
      // Create HUD container
      const hudContainer = document.createElement('div');
      hudContainer.id = 'hud-container';
      hudContainer.style.position = 'absolute';
      hudContainer.style.top = '0';
      hudContainer.style.left = '0';
      hudContainer.style.width = '100%';
      hudContainer.style.boxSizing = 'border-box';
      hudContainer.style.pointerEvents = 'none';
      hudContainer.style.zIndex = '100';
      hudContainer.style.padding = '20px';
      hudContainer.style.fontFamily = 'Arial, sans-serif';
      hudContainer.style.color = '#fff';
      hudContainer.style.display = 'flex';
      hudContainer.style.flexDirection = 'column';
      hudContainer.style.gap = '10px';

      // Make sure document.body exists before appending
      if (document && document.body) {
        document.body.appendChild(hudContainer);
        console.log('HUD container added to DOM');
      } else {
        console.error('Cannot append HUD: document.body not available');
        return; // Exit early if we can't create the UI
      }

      // Top HUD wrapper
      const topHUDWrapper = document.createElement('div');
      topHUDWrapper.style.display = 'flex';
      topHUDWrapper.style.justifyContent = 'space-between';
      topHUDWrapper.style.width = '100%';
      hudContainer.appendChild(topHUDWrapper);

      // Left HUD section (Health)
      const leftHUD = document.createElement('div');
      leftHUD.style.display = 'flex';
      leftHUD.style.flexDirection = 'column';
      leftHUD.style.maxWidth = '280px';
      topHUDWrapper.appendChild(leftHUD);

      // Shield container with tech frame
      const healthContainer = document.createElement('div');
      healthContainer.style.background =
        'linear-gradient(rgba(0,10,20,0.7), rgba(0,20,40,0.7))';
      healthContainer.style.border = '1px solid #00aaff';
      healthContainer.style.borderRadius = '5px';
      healthContainer.style.padding = '8px 12px';
      healthContainer.style.boxShadow =
        '0 0 8px rgba(0, 170, 255, 0.4), inset 0 0 10px rgba(0, 100, 200, 0.2)';
      healthContainer.style.marginBottom = '10px';
      leftHUD.appendChild(healthContainer);

      const healthHeader = document.createElement('div');
      healthHeader.style.display = 'flex';
      healthHeader.style.justifyContent = 'space-between';
      healthHeader.style.marginBottom = '5px';
      healthHeader.style.alignItems = 'center';
      healthContainer.appendChild(healthHeader);

      const healthLabel = document.createElement('div');
      healthLabel.textContent = 'SHIELD INTEGRITY';
      healthLabel.style.fontSize = '14px';
      healthLabel.style.fontWeight = 'bold';
      healthLabel.style.color = '#00ddff';
      healthLabel.style.textTransform = 'uppercase';
      healthLabel.style.letterSpacing = '1px';
      healthLabel.style.textShadow = '0 0 5px rgba(0, 200, 255, 0.7)';
      healthHeader.appendChild(healthLabel);

      // Percentage display
      const healthPercentage = document.createElement('div');
      healthPercentage.id = 'health-percentage';
      healthPercentage.textContent = '100%';
      healthPercentage.style.fontSize = '14px';
      healthPercentage.style.fontWeight = 'bold';
      healthPercentage.style.color = '#00ff88';
      healthPercentage.style.textShadow = '0 0 5px rgba(0, 255, 136, 0.7)';
      healthHeader.appendChild(healthPercentage);

      // Health bar with tech design
      const healthBarContainer = document.createElement('div');
      healthBarContainer.style.width = '100%';
      healthBarContainer.style.height = '15px';
      healthBarContainer.style.background = 'rgba(0, 0, 0, 0.5)';
      healthBarContainer.style.border = '1px solid #00aaff';
      healthBarContainer.style.borderRadius = '3px';
      healthBarContainer.style.overflow = 'hidden';
      healthBarContainer.style.position = 'relative';

      const healthBarInner = document.createElement('div');
      healthBarInner.id = 'health-bar-inner';
      healthBarInner.style.height = '100%';
      healthBarInner.style.width = '100%';
      healthBarInner.style.background =
        'linear-gradient(to right, #00ff88, #00ddff)';
      healthBarInner.style.transition = 'width 0.3s ease-out';
      healthBarContainer.appendChild(healthBarInner);

      // Add tech pattern overlay
      const healthBarPattern = document.createElement('div');
      healthBarPattern.style.position = 'absolute';
      healthBarPattern.style.top = '0';
      healthBarPattern.style.left = '0';
      healthBarPattern.style.width = '100%';
      healthBarPattern.style.height = '100%';
      healthBarPattern.style.backgroundImage =
        'linear-gradient(90deg, rgba(255,255,255,0.1) 1px, transparent 1px)';
      healthBarPattern.style.backgroundSize = '5px 100%';
      healthBarPattern.style.pointerEvents = 'none';
      healthBarContainer.appendChild(healthBarPattern);

      healthContainer.appendChild(healthBarContainer);

      // Fusion boost gauge: fills from fusion cells, drains while the boost burns.
      const boostContainer = document.createElement('div');
      boostContainer.id = 'boost-gauge';
      Object.assign(boostContainer.style, { background: 'linear-gradient(rgba(20,8,0,0.7), rgba(40,16,0,0.7))', border: '1px solid #ff8a2a', borderRadius: '5px',
        padding: '6px 12px 8px', boxShadow: '0 0 8px rgba(255, 130, 40, 0.35), inset 0 0 10px rgba(200, 80, 0, 0.2)', marginBottom: '10px', transition: 'box-shadow 0.15s' });
      const boostHeader = document.createElement('div');
      Object.assign(boostHeader.style, { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', marginBottom: '4px', whiteSpace: 'nowrap' });
      const boostLabel = document.createElement('div');
      boostLabel.id = 'boost-label';
      Object.assign(boostLabel.style, { fontSize: '13px', fontWeight: 'bold', color: '#ffb066', letterSpacing: '1px', textShadow: '0 0 5px rgba(255, 140, 40, 0.7)' });
      const boostValue = document.createElement('div');
      boostValue.id = 'boost-percentage';
      Object.assign(boostValue.style, { fontSize: '13px', fontWeight: 'bold', color: '#ffd29a' });
      boostHeader.append(boostLabel, boostValue);
      const boostTrack = document.createElement('div');
      Object.assign(boostTrack.style, { width: '100%', height: '9px', background: 'rgba(0,0,0,0.5)', border: '1px solid #b85a14', borderRadius: '3px', overflow: 'hidden' });
      const boostBar = document.createElement('div');
      boostBar.id = 'boost-bar-inner';
      Object.assign(boostBar.style, { height: '100%', width: '0%', background: 'linear-gradient(to right, #ff4d1a, #ffb347, #fff1a8)', transition: 'width 0.12s linear' });
      boostTrack.appendChild(boostBar);
      boostContainer.append(boostHeader, boostTrack);
      leftHUD.appendChild(boostContainer);
      this.hudElements.boostGauge = boostContainer; this.hudElements.boostBar = boostBar;
      this.hudElements.boostLabel = boostLabel; this.hudElements.boostValue = boostValue;

      // Weapon system section
      const weaponSystem = document.createElement('div');
      weaponSystem.style.background =
        'linear-gradient(rgba(0,10,20,0.7), rgba(0,20,40,0.7))';
      weaponSystem.style.border = '1px solid #00aaff';
      weaponSystem.style.borderRadius = '5px';
      weaponSystem.style.padding = '8px 12px';
      weaponSystem.style.boxShadow =
        '0 0 8px rgba(0, 170, 255, 0.4), inset 0 0 10px rgba(0, 100, 200, 0.2)';
      leftHUD.appendChild(weaponSystem);
      this.hudElements.weaponSystem = weaponSystem;

      const weaponLabel = document.createElement('div');
      weaponLabel.textContent = 'WEAPON SYSTEM';
      weaponLabel.style.fontSize = '14px';
      weaponLabel.style.fontWeight = 'bold';
      weaponLabel.style.color = '#00ddff';
      weaponLabel.style.textTransform = 'uppercase';
      weaponLabel.style.letterSpacing = '1px';
      weaponLabel.style.textShadow = '0 0 5px rgba(0, 200, 255, 0.7)';
      weaponLabel.style.marginBottom = '5px';
      weaponSystem.appendChild(weaponLabel);

      // Weapon selector
      const weaponSelector = document.createElement('div');
      weaponSelector.style.display = 'flex';
      weaponSelector.style.gap = '5px';
      weaponSelector.style.marginTop = '5px'; // Create weapon slots with numbers 1-4
      const weaponSlots = ['PULSE', 'LASER', 'MISSILE', 'PLASMA'];
      for (let i = 0; i < 4; i++) {
        const weaponSlot = document.createElement('div');
        weaponSlot.id = `weapon-slot-${i + 1}`;
        weaponSlot.className = 'weapon-slot';
        weaponSlot.style.flex = '1';
        weaponSlot.style.padding = '4px 0';
        weaponSlot.style.border = '1px solid #0088cc';
        weaponSlot.style.borderRadius = '3px';
        weaponSlot.style.textAlign = 'center';
        weaponSlot.style.fontSize = '12px';
        weaponSlot.style.background =
          i === 0 ? 'rgba(0, 170, 255, 0.3)' : 'rgba(0, 0, 0, 0.3)';
        weaponSlot.style.color = i === 0 ? '#ffffff' : '#0088cc';
        weaponSlot.style.cursor = i === 0 ? 'pointer' : 'not-allowed';
        weaponSlot.style.transition = 'all 0.2s ease';
        weaponSlot.style.position = 'relative';
        weaponSlot.style.opacity = i === 0 ? '1.0' : '0.5';
        weaponSlot.innerHTML = `<div style="font-weight: bold;">${
          i + 1
        }</div><div style="font-size: 10px;">${weaponSlots[i]}</div>${
          i === 0 ? '<div style="font-size: 9px;">∞</div>' : ''
        }`;

        weaponSlot.onmouseover = () => {
          if (weaponSlot.style.background !== 'rgba(0, 170, 255, 0.3)') {
            weaponSlot.style.background = 'rgba(0, 100, 150, 0.3)';
            weaponSlot.style.color = '#00aaff';
          }
        };

        weaponSlot.onmouseout = () => {
          if (weaponSlot.style.background !== 'rgba(0, 170, 255, 0.3)') {
            weaponSlot.style.background = 'rgba(0, 0, 0, 0.3)';
            weaponSlot.style.color = '#0088cc';
          }
        };

        weaponSelector.appendChild(weaponSlot);
      }

      weaponSystem.appendChild(weaponSelector);

      // Right HUD section (Score, etc.)
      const rightHUD = document.createElement('div');
      rightHUD.style.textAlign = 'right';
      rightHUD.style.display = 'flex';
      rightHUD.style.flexDirection = 'column';
      rightHUD.style.alignItems = 'flex-end';
      rightHUD.style.marginRight = '2.2em';
      topHUDWrapper.appendChild(rightHUD);

      // Score display with tech frame
      const scoreContainer = document.createElement('div');
      scoreContainer.style.background =
        'linear-gradient(rgba(0,10,20,0.7), rgba(0,20,40,0.7))';
      scoreContainer.style.border = '1px solid #00aaff';
      scoreContainer.style.borderRadius = '5px';
      scoreContainer.style.padding = '8px 15px';
      scoreContainer.style.boxShadow =
        '0 0 8px rgba(0, 170, 255, 0.4), inset 0 0 10px rgba(0, 100, 200, 0.2)';
      scoreContainer.style.marginBottom = '10px';
      scoreContainer.style.width = '150px';
      scoreContainer.style.textAlign = 'center';
      rightHUD.appendChild(scoreContainer);

      const scoreLabel = document.createElement('div');
      scoreLabel.textContent = 'COMBAT SCORE';
      scoreLabel.style.fontSize = '14px';
      scoreLabel.style.fontWeight = 'bold';
      scoreLabel.style.color = '#00ddff';
      scoreLabel.style.textTransform = 'uppercase';
      scoreLabel.style.letterSpacing = '1px';
      scoreLabel.style.textShadow = '0 0 5px rgba(0, 200, 255, 0.7)';
      scoreLabel.style.marginBottom = '5px';
      scoreContainer.appendChild(scoreLabel);

      const scoreDisplay = document.createElement('div');
      scoreDisplay.id = 'score-display';
      scoreDisplay.style.fontSize = '24px';
      scoreDisplay.style.fontWeight = 'bold';
      scoreDisplay.style.fontFamily = 'Arial Black, sans-serif';
      scoreDisplay.style.color = '#ffffff';
      scoreDisplay.style.textShadow = '0 0 10px rgba(0, 170, 255, 0.7)';
      scoreDisplay.textContent = '0';
      scoreContainer.appendChild(scoreDisplay);

      // Enemy counter with tech frame
      const enemyContainer = document.createElement('div');
      enemyContainer.style.background =
        'linear-gradient(rgba(0,10,20,0.7), rgba(0,20,40,0.7))';
      enemyContainer.style.border = '1px solid #00aaff';
      enemyContainer.style.borderRadius = '5px';
      enemyContainer.style.padding = '8px 15px';
      enemyContainer.style.boxShadow =
        '0 0 8px rgba(0, 170, 255, 0.4), inset 0 0 10px rgba(0, 100, 200, 0.2)';
      enemyContainer.style.width = '150px';
      enemyContainer.style.textAlign = 'center';
      rightHUD.appendChild(enemyContainer);

      const enemyLabel = document.createElement('div');
      enemyLabel.textContent = 'THREAT ANALYSIS';
      enemyLabel.style.fontSize = '14px';
      enemyLabel.style.fontWeight = 'bold';
      enemyLabel.style.color = '#00ddff';
      enemyLabel.style.textTransform = 'uppercase';
      enemyLabel.style.letterSpacing = '1px';
      enemyLabel.style.textShadow = '0 0 5px rgba(0, 200, 255, 0.7)';
      enemyLabel.style.marginBottom = '5px';
      enemyContainer.appendChild(enemyLabel);

      const enemyCountDisplay = document.createElement('div');
      enemyCountDisplay.id = 'enemy-count-display';
      enemyCountDisplay.style.fontSize = '18px';
      enemyCountDisplay.style.fontWeight = 'bold';
      enemyCountDisplay.style.color = '#ff6600';
      enemyCountDisplay.style.textShadow = '0 0 5px rgba(255, 102, 0, 0.7)';
      enemyCountDisplay.textContent = 'SCANNING...';
      enemyContainer.appendChild(enemyCountDisplay);

      this.hudElements.healthBar = healthBarInner;
      this.hudElements.healthPercentage = healthPercentage;
      this.hudElements.scoreDisplay = scoreDisplay;
      this.hudElements.enemyCountDisplay = enemyCountDisplay;

      // Game over display (initially hidden)
      const gameOverDisplay = document.createElement('div');
      gameOverDisplay.id = 'game-over-display';
      installTheme();
      gameOverDisplay.style.fontFamily = 'var(--dk-font)';
      gameOverDisplay.style.position = 'absolute';
      gameOverDisplay.style.top = '50%';
      gameOverDisplay.style.left = '50%';
      gameOverDisplay.style.transform = 'translate(-50%, -50%)';
      gameOverDisplay.style.textAlign = 'center';
      gameOverDisplay.style.display = 'none';
      gameOverDisplay.style.zIndex = '200';
      gameOverDisplay.style.pointerEvents = 'auto';
      gameOverDisplay.style.width = '400px';
      gameOverDisplay.style.padding = '30px';
      gameOverDisplay.style.background =
        'linear-gradient(rgba(0,0,0,0.85), rgba(40,0,0,0.95))';
      gameOverDisplay.style.border = '2px solid #ff0044';
      gameOverDisplay.style.borderRadius = '10px';
      gameOverDisplay.style.boxShadow =
        '0 0 30px rgba(255, 0, 68, 0.5), inset 0 0 30px rgba(255, 0, 68, 0.2)';

      const gameOverTitle = document.createElement('h2');
      gameOverTitle.textContent = 'SYSTEM FAILURE';
      gameOverTitle.style.color = '#ff0044';
      gameOverTitle.style.fontSize = '36px';
      gameOverTitle.style.fontFamily = 'Arial Black, sans-serif';
      gameOverTitle.style.textTransform = 'uppercase';
      gameOverTitle.style.letterSpacing = '3px';
      gameOverTitle.style.marginBottom = '20px';
      gameOverTitle.style.textShadow = '0 0 10px rgba(255, 0, 68, 0.7)';
      gameOverDisplay.appendChild(gameOverTitle);

      const finalScore = document.createElement('p');
      finalScore.id = 'final-score';
      finalScore.style.fontSize = '24px';
      finalScore.style.marginBottom = '30px';
      finalScore.style.color = '#ffffff';
      finalScore.style.textShadow = '0 0 5px rgba(255, 255, 255, 0.7)';
      gameOverDisplay.appendChild(finalScore);

      const buttonContainer = document.createElement('div');
      buttonContainer.style.display = 'flex';
      buttonContainer.style.gap = '20px';
      buttonContainer.style.justifyContent = 'center';

      const restartButton = document.createElement('button');
      restartButton.textContent = 'REBOOT';
      restartButton.style.padding = '12px 30px';
      restartButton.style.fontSize = '18px';
      restartButton.style.fontWeight = 'bold';
      restartButton.style.background =
        'linear-gradient(to bottom, #cc0033, #990022)';
      restartButton.style.color = '#fff';
      restartButton.style.border = '1px solid #ff0044';
      restartButton.style.borderRadius = '5px';
      restartButton.style.cursor = 'pointer';
      restartButton.style.textTransform = 'uppercase';
      restartButton.style.letterSpacing = '2px';
      restartButton.style.boxShadow = '0 0 10px rgba(255, 0, 68, 0.5)';
      restartButton.style.transition = 'all 0.2s ease';
      restartButton.onmouseover = () => {
        restartButton.style.background =
          'linear-gradient(to bottom, #dd0044, #aa0033)';
        restartButton.style.boxShadow = '0 0 15px rgba(255, 0, 68, 0.7)';
      };
      restartButton.onmouseout = () => {
        restartButton.style.background =
          'linear-gradient(to bottom, #cc0033, #990022)';
        restartButton.style.boxShadow = '0 0 10px rgba(255, 0, 68, 0.5)';
      };
      restartButton.onclick = () => {
        if (this.game && typeof this.game.restartGame === 'function') {
          this.game.restartGame();
        } else {
          window.location.reload();
        }
      };
      styleKey(restartButton, 'primary');
      buttonContainer.appendChild(restartButton);

      const levelSelectButton = document.createElement('button');
      levelSelectButton.textContent = 'MISSION SELECT';
      levelSelectButton.style.padding = '12px 30px';
      levelSelectButton.style.fontSize = '18px';
      levelSelectButton.style.fontWeight = 'bold';
      levelSelectButton.style.background =
        'linear-gradient(to bottom, #0088ff, #0044aa)';
      levelSelectButton.style.color = '#fff';
      levelSelectButton.style.border = '1px solid #00aaff';
      levelSelectButton.style.borderRadius = '5px';
      levelSelectButton.style.cursor = 'pointer';
      levelSelectButton.style.textTransform = 'uppercase';
      levelSelectButton.style.letterSpacing = '2px';
      levelSelectButton.style.boxShadow = '0 0 10px rgba(0, 136, 255, 0.5)';
      levelSelectButton.style.transition = 'all 0.2s ease';
      levelSelectButton.onmouseover = () => {
        levelSelectButton.style.background =
          'linear-gradient(to bottom, #0099ff, #0055bb)';
        levelSelectButton.style.boxShadow = '0 0 15px rgba(0, 136, 255, 0.7)';
      };
      levelSelectButton.onmouseout = () => {
        levelSelectButton.style.background =
          'linear-gradient(to bottom, #0088ff, #0044aa)';
        levelSelectButton.style.boxShadow = '0 0 10px rgba(0, 136, 255, 0.5)';
      };
      levelSelectButton.onclick = () => {
        if (this.game && typeof this.game.showLevelSelection === 'function') {
          this.game.showLevelSelection();
        }
      };
      styleKey(levelSelectButton);
      buttonContainer.appendChild(levelSelectButton);

      gameOverDisplay.appendChild(buttonContainer);
      document.body.appendChild(gameOverDisplay);

      this.hudElements.gameOverDisplay = gameOverDisplay;
      this.hudElements.finalScore = finalScore;

      // Add animation style for the health bar
      const hudStyle = document.createElement('style');
      hudStyle.textContent = `
        @keyframes healthPulse {
          0% { opacity: 0.7; }
          50% { opacity: 1; }
          100% { opacity: 0.7; }
        }
        
        .weapon-slot {
          user-select: none;
          pointer-events: auto;
        }
      `;
      document.head.appendChild(hudStyle);
    } catch (error) {
      console.error('Error initializing HUD:', error);
    }
  }

  createStartScreen() {
    try {
      this.startScreen?.remove();
      console.log('Creating start screen');
      const startScreen = document.createElement('div');
      startScreen.style.position = 'absolute';
      startScreen.style.top = '0';
      startScreen.style.left = '0';
      startScreen.style.width = '100%';
      startScreen.style.height = '100%';
      startScreen.style.backgroundColor = 'rgba(0, 0, 0, 0.7)';
      startScreen.style.display = 'flex';
      startScreen.style.flexDirection = 'column';
      startScreen.style.justifyContent = 'center';
      startScreen.style.alignItems = 'center';
      startScreen.style.zIndex = '1000';

      startScreen.style.backgroundColor = 'rgba(2, 6, 10, 0.72)';
      installTheme();
      if (!document.getElementById('dk-menu-style')) {
        const menuStyle = document.createElement('style');
        menuStyle.id = 'dk-menu-style';
        menuStyle.textContent = `
          .dk-menu { width: min(1080px, calc(100vw - 32px)); max-height: calc(100dvh - 32px); overflow-y: auto; padding: 30px 36px 24px;
            display: grid; gap: 22px; }
          .dk-menu-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 20px; flex-wrap: wrap;
            padding-bottom: 18px; border-bottom: 1px solid var(--dk-edge); }
          .dk-wordmark { margin: 0; display: grid; font: 400 clamp(46px, 6.4vw, 78px)/0.9 var(--dk-heading); letter-spacing: 0.03em; color: var(--dk-amber); text-shadow: 0 2px 0 #7a4a05, 0 0 18px rgba(245, 158, 11, 0.3); }
          .dk-wordmark small { font: 600 0.4em/1.2 var(--dk-font); letter-spacing: 0.62em; color: #cbd5e1; text-shadow: none; }
          .dk-brand { display: flex; align-items: center; gap: 22px; } .dk-brand img { width: clamp(84px, 10vw, 128px); height: auto; }
          .dk-tagline { margin: 10px 0 0; color: var(--dk-dim); font: 400 17px/1.4 var(--dk-font); max-width: 46ch; }
          .dk-menu-body { display: grid; grid-template-columns: 1.15fr 1fr; gap: 18px 36px; align-items: start; }
          .dk-menu-col { display: grid; gap: 10px; align-content: start; }
          .dk-menu-col > .dk-btn { width: 100%; }
          .dk-menu-col h2 { margin: 0 0 2px; font: 600 14px/1.2 var(--dk-font); letter-spacing: 0.08em; color: var(--dk-dim); }
          .dk-menu #start-game-btn { min-height: 64px; font-size: 22px !important; }
          .dk-menu .dk-status { margin: 0; color: #9fd8e6; font: 400 14px/1.4 var(--dk-font); }
          .dk-menu .dk-daily-note { margin: -4px 0 0; color: #e8c97a; font: 400 13px/1.4 var(--dk-font); }
          .dk-controls { display: flex; flex-wrap: wrap; gap: 8px 18px; padding-top: 16px; border-top: 1px solid var(--dk-edge);
            color: var(--dk-dim); font: 400 13px/1.3 var(--dk-font); }
          .dk-controls span { white-space: nowrap; }
          .dk-about { margin-left: auto; color: #9fd8e6; } .dk-about:focus-visible { outline: 2px solid var(--dk-cyan, #22d3ee); outline-offset: 3px; }
          .dk-device-note { margin: 0; padding: 12px 16px; border: 1px solid #f59e0b; background: rgba(245, 158, 11, 0.12); color: #ffe2b0; font: 500 17px/1.4 var(--dk-font); }
          .dk-controls kbd { display: inline-block; min-width: 1.4em; padding: 2px 6px; margin-right: 4px; border: 1px solid #2f6276; border-bottom-width: 2px;
            border-radius: 3px; background: #0c1e27; color: var(--dk-ink); font: 600 12px/1.2 var(--dk-font); text-align: center; }
          @media (max-width: 760px) {
            .dk-menu { padding: 22px 18px; }
            .dk-menu-body { grid-template-columns: 1fr; }
            .dk-wordmark { font-size: clamp(30px, 9.5vw, 46px); } .dk-brand { gap: 14px; } .dk-brand img { width: 72px; }
          }
          @media (max-height: 700px) { .dk-menu { gap: 14px; padding-top: 20px; } .dk-wordmark { font-size: 52px; } .dk-tagline { font-size: 15px; } }
          /* Big screens: a bigger console, so it does not float small in the middle. */
          @media (min-width: 1600px) and (min-height: 950px) {
            .dk-menu { width: min(1280px, calc(100vw - 64px)); padding: 40px 48px 30px; gap: 28px; }
            .dk-wordmark { font-size: 96px; } .dk-brand img { width: 160px; } .dk-tagline { font-size: 20px; }
            .dk-menu .dk-btn { min-height: 56px; font-size: 18px !important; }
            .dk-menu .dk-btn .dk-meta { font-size: 15px; }
            .dk-menu #start-game-btn { min-height: 76px; font-size: 26px !important; }
            .dk-menu .dk-status, .dk-controls { font-size: 15px; }
          }
        `;
        document.head.appendChild(menuStyle);
      }
      const menu = document.createElement('div');
      menu.className = 'title-container dk-panel dk-menu';
      const head = document.createElement('header'); head.className = 'dk-menu-head';
      const brand = document.createElement('div');
      const wordmark = document.createElement('h1'); wordmark.className = 'dk-wordmark'; wordmark.append('KESTREL ', Object.assign(document.createElement('small'), { textContent: 'SALVAGE' }));
      const tagline = document.createElement('p'); tagline.className = 'dk-tagline';
      tagline.textContent = 'Fly into the sealed Asterion mines and bring the miners home.';
      const emblem = document.createElement('img'); emblem.src = '/brand/emblem.svg'; emblem.alt = '';
      const names = document.createElement('div'); names.append(wordmark, tagline);
      brand.className = 'dk-brand'; brand.append(emblem, names);
      const headActions = document.createElement('div'); headActions.className = 'dk-menu-account';
      head.append(brand, headActions);
      // Left: flying. Right: the ship, other modes and tools.
      const fly = document.createElement('section'); fly.className = 'dk-menu-col'; fly.setAttribute('aria-label', 'Fly');
      const campaign = document.createElement('div'); campaign.className = 'dk-menu-col';
      const startBtn = createKey('START CAMPAIGN', { id: 'start-game-btn', variant: 'primary' });
      campaign.append(startBtn);
      fly.append(campaign, createKey('SELECT MISSION', { id: 'select-level-btn', meta: 'Any unlocked mission' }));
      const base = document.createElement('section'); base.className = 'dk-menu-col'; base.setAttribute('aria-label', 'Hangar and more');
      const body = document.createElement('div'); body.className = 'dk-menu-body';
      body.append(fly, base);
      // A short controls reference, in the player's own key bindings.
      const controls = document.createElement('footer'); controls.className = 'dk-controls'; controls.setAttribute('aria-label', 'Controls');
      const keys = /** @type {[string, string[]][]} */ ([
        ['Move', [this.boundKey('forward', 'KeyW'), this.boundKey('left', 'KeyA'), this.boundKey('backward', 'KeyS'), this.boundKey('right', 'KeyD')]],
        ['Aim', ['Mouse']], ['Fire', ['Click', this.boundKey('fire', 'KeyF')]], ['Boost', [this.boundKey('boost', 'KeyB')]],
        ['Roll', [this.boundKey('rollLeft', 'KeyQ'), this.boundKey('rollRight', 'KeyE')]], ['Up / down', [this.boundKey('up', 'Space'), this.boundKey('down', 'ShiftLeft')]],
        ['Weapons', ['1–4']], ['Map', [this.boundKey('map', 'KeyM')]], ['Pause', ['Esc']],
      ]);
      for (const [label, codes] of keys) {
        const item = document.createElement('span');
        for (const code of codes) { const kbd = document.createElement('kbd'); kbd.textContent = code; item.append(kbd); }
        item.append(label);
        controls.append(item);
      }
      const about = document.createElement('a');
      about.id = 'about-link'; about.className = 'dk-about'; about.href = '/about.html'; about.target = '_blank'; about.rel = 'noopener'; about.textContent = 'Privacy and credits';
      controls.append(about);
      const deviceNotice = createDeviceNotice();
      menu.append(head, ...(deviceNotice ? [deviceNotice] : []), body, controls);
      startScreen.append(menu);
      document.body.appendChild(startScreen);
      this.startScreen = startScreen;
      const hangarButton = createKey('HANGAR', { id: 'hangar-btn' });
      const hangarLabel = () => setKeyLabel(hangarButton, 'HANGAR', `${(this.game.hangar ??= new Hangar()).credits} credits`);
      hangarLabel();
      hangarButton.onclick = () => openHangar(this.game.hangar ??= new Hangar(), { onClose: () => { hangarLabel(); hangarButton.focus(); void this.game.account?.syncNow(); } });
      const onlineButton = createKey('PLAY ONLINE', { id: 'play-online-btn', meta: 'Anarchy and co-op', onClick: () => this.game.showOnlineLobby() });
      base.append(hangarButton, onlineButton);
      const daily = this.game.todaysChallenge?.();
      if (daily) {
        const records = this.game.dailyRecords ??= new DailyRecords();
        const today = records.get(daily.dayKey), streak = records.streak(daily.dayKey) || records.streak(dayKey(new Date(Date.parse(`${daily.dayKey}T00:00:00Z`) - 86_400_000)));
        const dailyButton = createKey('DAILY CHALLENGE', { id: 'daily-challenge-btn', meta: `${daily.missionName} · ${daily.modifier.label}`, onClick: () => this.game.startDailyChallenge() });
        dailyButton.title = `${daily.modifier.summary}. Same mission, seed and rules for everyone today (UTC).`;
        const dailyStatus = document.createElement('p');
        dailyStatus.id = 'daily-challenge-status'; dailyStatus.className = 'dk-status';
        dailyStatus.textContent = [today ? `Best today ${formatMissionTime(today.timeMs)}${today.medal ? ` ${MEDAL_ICONS[/** @type {'gold'} */ (today.medal)]}` : ''}` : 'Not flown today',
          streak ? `streak ${streak} day${streak === 1 ? '' : 's'}` : '',
          today ? '' : `first finish pays +${dailyBonus(streak + 1)} credits`].filter(Boolean).join(', ');
        // Today's server board, when a game server is set.
        const dailyBoard = document.createElement('p');
        dailyBoard.id = 'daily-leaderboard'; dailyBoard.className = 'dk-daily-note';
        fly.append(dailyButton, dailyStatus, dailyBoard);
        const api = createGameServerApi();
        if (api.available) void api.leaderboard(daily.id).then(result => {
          if (!dailyBoard.isConnected || !Array.isArray(result?.entries) || !result.entries.length) return;
          dailyBoard.textContent = `Today’s top pilots: ${result.entries.slice(0, 3).map((/** @type {any} */ entry, /** @type {number} */ i) => `${i + 1}. ${entry.name} ${formatMissionTime(entry.timeMs)}`).join(', ')}`;
        });
      }
      // Featured mission: hand-picked on the server (scripts/moderate.mjs feature ...).
      const featuredApi = createGameServerApi();
      if (featuredApi.available) void featuredApi.featured().then(result => {
        const pick = result?.featured;
        if (!pick || !fly.isConnected || fly.querySelector('#featured-mission-btn')) return;
        const authored = pick.kind === 'mission' ? this.game.levelManager?.levels.findIndex((/** @type {any} */ level) => level.id === pick.id && (level.campaignOrder || level.team)) ?? -1 : -1;
        if (pick.kind === 'mission' && authored === -1) return;
        const label = pick.kind === 'shared' ? `${pick.level.name} · by ${pick.level.author}` : this.game.levelManager.levels[authored].name;
        const button = createKey('FEATURED MISSION', { id: 'featured-mission-btn', meta: label, onClick: async () => {
          if (pick.kind === 'mission') { this.game.selectLevel(authored); return; }
          const got = await featuredApi.getLevel(pick.id);
          if (got?.document) this.game.startLevelDocument(got.document);
          else this.showMessage('The featured mission could not be downloaded.', 2600, '#ff9944');
        } });
        if (pick.note) button.title = pick.note;
        const note = document.createElement('p'); note.className = 'dk-daily-note'; note.id = 'featured-mission-note';
        note.textContent = pick.note || 'Picked by the server crew';
        fly.append(button, note);
      });
      const myLevelsButton = createKey('MY LEVELS', { id: 'my-levels-btn', meta: 'Play and share your own', onClick: () => this.game.showUserLevels() });
      const designerLink = document.createElement('a');
      designerLink.href = '/editor.html'; designerLink.id = 'level-designer-link';
      setKeyLabel(designerLink, 'LEVEL DESIGNER', 'Build a mine');
      styleKey(designerLink);
      const settingsButton = this.createSettingsButton();
      base.append(myLevelsButton, designerLink, settingsButton);
      // Pilot account: shown once the game server says sign-in is on.
      const account = this.game.accountService?.();
      if (account) {
        const accountButton = createKey('', { id: 'account-btn', small: true });
        const showAccount = () => {
          accountButton.style.display = account.status.enabled ? '' : 'none';
          accountButton.textContent = accountButtonLabel(account.status);
        };
        accountButton.onclick = () => openAccount(account, { onClose: () => document.getElementById('account-btn')?.focus() });
        headActions.append(accountButton);
        showAccount();
        const unsubscribe = account.subscribe(() => { if (!accountButton.isConnected) { unsubscribe(); return; } showAccount(); });
      }

      // Add event listener for the level selection button
      const selectLevelBtn = document.getElementById('select-level-btn');
      if (selectLevelBtn) {
        selectLevelBtn.addEventListener('click', () => {
          this.game.showLevelSelection();
        });
      }

      const startButton = document.getElementById('start-game-btn');
      this.describeCampaignStart(startButton);
      startButton.addEventListener('click', () => this.game.continueCampaign());
      // An invite link (?room=ABCD) opens the lobby straight away, once per page load.
      if (!this.inviteHandled && parseInvite(globalThis.location?.search ?? '').room) { this.inviteHandled = true; this.game.showOnlineLobby(); }
      return startButton;
    } catch (error) {
      console.error('Error creating start screen:', error);
      return null;
    }
  }

  /** Label the main campaign button from saved progress and show a short status line. */
  describeCampaignStart(startButton) {
    const campaign = this.game?.campaignMissions?.() ?? [];
    const progress = this.game?.campaignProgress;
    if (!startButton || !progress || !campaign.length) return;
    const completed = progress.completedCount(campaign), next = progress.nextMission(campaign);
    const label = startButton.querySelector('.dk-label') ?? startButton.querySelector('span') ?? startButton;
    label.textContent = completed === 0 ? 'START CAMPAIGN'
      : next ? `CONTINUE · MISSION ${String(next.campaignOrder).padStart(2, '0')}` : 'REPLAY CAMPAIGN';
    startButton.setAttribute('aria-label', completed === 0 ? 'Start campaign at mission 1'
      : next ? `Continue campaign at mission ${next.campaignOrder}, ${next.name}` : 'Replay campaign from mission 1');
    const difficulty = DIFFICULTIES[this.game?.settings?.values?.difficulty ?? 'pilot'] ?? DIFFICULTIES.pilot;
    const status = document.createElement('p');
    status.id = 'campaign-progress-status';
    status.textContent = `${completed === 0 ? '' : next ? `Campaign progress: ${completed} of ${campaign.length} missions · Next: ${next.name} · `
      : `Campaign complete: all ${campaign.length} missions extracted · `}Difficulty: ${difficulty.label}`;
    status.className = 'dk-status';
    startButton.after(status);
  }

  // Update weapon UI to reflect current weapon selection and ammo counts
  updateWeaponUI() {
    const weaponTypes = ['pulse', 'laser', 'missile', 'plasma'];

    for (let i = 0; i < 4; i++) {
      const slot = document.getElementById(`weapon-slot-${i + 1}`);
      const weaponType = weaponTypes[i];

      if (slot) {
        const isUnlocked =
          this.gameState.weaponInventory?.[weaponType]?.unlocked ||
          weaponType === 'pulse';
        const isSelected = this.gameState.currentWeapon === weaponType;
        const ammo = this.gameState.weaponInventory?.[weaponType]?.ammo || 0;

        // Update appearance
        slot.style.opacity = isUnlocked ? '1.0' : '0.5';
        slot.style.background = isSelected
          ? 'rgba(0, 170, 255, 0.3)'
          : 'rgba(0, 0, 0, 0.3)';
        slot.style.color = isSelected ? '#ffffff' : '#0088cc';

        // Update ammo display
        const ammoDisplay = ammo === Infinity ? '∞' : ammo;
        slot.innerHTML = `<div style="font-weight: bold;">${i + 1}</div>
                          <div style="font-size: 10px;">${weaponTypes[
                            i
                          ].toUpperCase()}</div>
                          ${
                            isUnlocked
                              ? `<div style="font-size: 9px;">${ammoDisplay}</div>`
                              : ''
                          }`;

        // Update click handler
        slot.onclick = isUnlocked
          ? () => {
              this.gameState.switchWeapon(weaponType);
            }
          : null;

        slot.style.cursor = isUnlocked ? 'pointer' : 'not-allowed';
      }
    }
  }

  // Create level selection screen
  createLevelSelect(game) {
    this.levelSelectMenu?.remove();
    this.levelSelectMenu = createMissionSelect(game.levelManager.levels,
      index => game.startSession({ endless: false, levelIndex: index }), () => game.showMainMenu(),
      { userLevels: () => game.showUserLevels(), hiddenIndex: game.importedLevelIndex,
        progress: level => (level.campaignOrder && level.id ? game.campaignProgress?.get(level.id) ?? null : null),
        resetProgress: () => { game.resetCampaignProgress(); this.createLevelSelect(game); },
        difficulty: game.settings ? { value: game.settings.values.difficulty, onChange: value => game.settings.update({ difficulty: value }) } : undefined });
    document.body.appendChild(this.levelSelectMenu);
    this.levelSelectMenu.querySelector('button')?.focus();
    return this.levelSelectMenu;
  }
  /** My Levels and user campaigns share one pair of libraries per page. */
  userLibraries() {
    this.userLevelLibrary ??= new UserLevelLibrary();
    this.userCampaignLibrary ??= new UserCampaignLibrary();
    return { levels: this.userLevelLibrary, campaigns: this.userCampaignLibrary };
  }
  createUserLevels(game) {
    this.levelSelectMenu?.remove();
    const { levels, campaigns } = this.userLibraries();
    this.levelSelectMenu = createUserLevels(document => game.startLevelDocument(document), () => game.showMainMenu(), levels,
      { campaigns, playCampaign: (key, index) => game.playUserCampaign(key, index) });
    document.body.appendChild(this.levelSelectMenu);
    this.levelSelectMenu.querySelector('button')?.focus();
    return this.levelSelectMenu;
  }
  hideLevelSelect() {
    if (this.levelSelectMenu) {
      this.levelSelectMenu.style.display = 'none';
    }
  }

  /** @param {{meta?: boolean}} [options] the detail line fits the wide main menu, not the pause menu */
  createSettingsButton({ meta = true } = {}) {
    const button = createKey('SETTINGS', meta ? { meta: 'Controls, camera, sound' } : {});
    button.addEventListener('click', () => this.showSettings());
    return button;
  }

  showSettings() {
    if (!['menu', 'paused'].includes(this.game.session.phase)) return false;
    this.game.inputManager?.clearKeys();
    this.settingsDialog ??= new SettingsDialog(this.game.settings, this.game.controls ?? null);
    this.settingsDialog.open();
    return true;
  }

  // Create pause menu
  createPauseMenu() {
    if (this.pauseMenu) return this.pauseMenu;
    installTheme();
    const pauseMenu = document.createElement('div');
    pauseMenu.className = 'pause-menu';
    Object.assign(pauseMenu.style, { position: 'absolute', inset: '0', display: 'flex', justifyContent: 'center', alignItems: 'center',
      background: 'rgba(2, 6, 10, 0.72)', zIndex: '1000', backdropFilter: 'blur(5px)' });
    const style = document.createElement('style');
    style.textContent = `
      .pause-panel { width: min(560px, calc(100vw - 32px)); max-height: calc(100dvh - 32px); overflow-y: auto; padding: 22px 26px; display: grid; gap: 14px; }
      .pause-panel h1 { margin: 0; text-align: center; font: 400 38px/1 var(--dk-heading); letter-spacing: 0.12em; color: #fff;
        background: linear-gradient(#ffffff 30%, #22d3ee); -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
        filter: drop-shadow(0 0 10px rgba(0, 170, 255, 0.5)); }
      .pause-keys { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
      .pause-keys .continue-btn { grid-column: 1 / -1; min-height: 54px; font-size: 19px !important; }
      .pause-keys .dk-btn { width: 100%; }
      @media (max-width: 480px) { .pause-keys { grid-template-columns: 1fr; } }
    `;
    const panel = document.createElement('div');
    panel.className = 'pause-panel dk-panel';
    const title = document.createElement('h1');
    title.textContent = 'PAUSED';
    const keys = document.createElement('div');
    keys.className = 'pause-keys';
    const continueBtn = createKey('CONTINUE', { variant: 'primary', onClick: () => this.game.resumeGame() });
    continueBtn.classList.add('pause-btn', 'continue-btn');
    const settingsButton = this.createSettingsButton({ meta: false });
    const selectLevelBtn = createKey('SELECT MISSION', { onClick: () => this.game?.showLevelSelection() });
    selectLevelBtn.classList.add('pause-btn', 'select-level-btn');
    const restartBtn = createKey('RESTART MISSION', { onClick: () => this.game?.restartLevel() });
    restartBtn.classList.add('pause-btn', 'restart-btn');
    const quitBtn = createKey('RETURN TO BASE', { variant: 'danger', onClick: () => this.game.showMainMenu() });
    quitBtn.classList.add('pause-btn', 'quit-btn');
    keys.append(continueBtn, settingsButton, selectLevelBtn, restartBtn, quitBtn);
    this.missionLog = new MissionLogPanel();
    panel.append(title, this.missionLog.root, keys);
    pauseMenu.append(style, panel);
    document.body.appendChild(pauseMenu);
    this.pauseMenu = pauseMenu;
    return pauseMenu;
  }

  // Toggle pause menu visibility
  togglePauseMenu() {
    this.game.togglePause();
  }

  /** Version-13 story events: radio lines, data logs and rescued survivors.
   * @param {import('../core/StoryController.js').StoryEvent} event */
  showStoryEvent(event) {
    const cue = event.kind === 'message' ? 'commsIn' : event.kind === 'log' ? 'logFound' : 'powerup';
    if (this.audioManager?.initialized) {
      try { this.audioManager.playSound(cue, { volume: event.kind === 'survivor' ? 0.5 : 0.45 }); }
      catch (error) { console.warn('Unable to play story cue:', error); }
    }
    if (event.kind !== 'survivor') this.game?.cockpit?.signalComms?.(this.game.session.timeMs);
    if (event.kind === 'message') this.comms.push(event.speaker.toUpperCase(), event.text);
    else if (event.kind === 'log') {
      this.showMessage(`DATA LOG ${event.found}/${event.total} RECOVERED`, 2200, '#ffd27a');
      this.comms.push(`LOG · ${event.title.toUpperCase()}`, event.text, 'log');
    } else this.showMessage(`SURVIVOR ABOARD · ${event.name} (${event.aboard}/${event.total}) · Reach extraction to bring them home`, 3200, '#ffd27a');
  }

  /** @param {{ openComms?: boolean }} [options] */
  showPauseMenu(options = {}) {
    this.comms?.setPaused(true);
    const menu = this.createPauseMenu();
    this.updateOnlinePause(menu);
    this.missionLog?.render(this.game?.missionStatus?.() ?? null, this.game?.story?.history ?? [], options);
    menu.style.display = 'flex';
    if (options.openComms) this.missionLog?.comms.querySelector('summary')?.focus();
  }

  /** Online: the room code, an invite link to copy, and a reminder that the match
   * goes on while this menu is open. Restart is hidden: the server runs the match.
   * @param {HTMLElement} menu */
  updateOnlinePause(menu) {
    const online = this.game?.online;
    const restart = /** @type {HTMLElement | null} */ (menu.querySelector('.restart-btn'));
    if (restart) restart.style.display = online ? 'none' : '';
    let info = /** @type {HTMLElement | null} */ (menu.querySelector('#online-pause-info'));
    if (!online) { info?.remove(); return; }
    if (!info) {
      info = document.createElement('div'); info.id = 'online-pause-info';
      Object.assign(info.style, { padding: '10px 14px', border: '1px solid #2f6a7c', borderRadius: '4px', color: '#cafaff', textAlign: 'center', font: '15px var(--dk-font)' });
      menu.querySelector('h1')?.after(info);
    }
    const text = document.createElement('p');
    text.textContent = `ONLINE · Room ${online.room} · The match keeps running while you are paused.`;
    text.style.margin = '0 0 8px';
    const copy = document.createElement('button'); copy.type = 'button'; copy.id = 'copy-invite-btn'; copy.textContent = 'COPY INVITE LINK';
    styleKey(copy, null, { small: true });
    copy.onclick = async () => {
      const link = inviteLink(globalThis.location.href, online.room ?? '', online.url, officialServer());
      try { await navigator.clipboard.writeText(link); copy.textContent = 'COPIED'; } catch { copy.textContent = link; }
    };
    info.replaceChildren(text, copy);
  }

  hidePauseMenu() {
    if (this.pauseMenu) this.pauseMenu.style.display = 'none';
    this.comms?.setPaused(false);
  }

  showArenaGuide() {
    this.arenaGuide?.remove();
    const guide = document.createElement('aside');
    guide.id = 'arena-guide';
    guide.textContent = this.game.levelManager.currentLevel?.combat
      ? 'COMBAT TRAINING · Clear 2 drones · Click to capture mouse/fire pulse · Walls provide cover · Esc pause'
      : 'FLIGHT TRAINING · Fly through the cyan doorway and return. Q/E roll · Arrows look · Esc pause';
    // Two lines: the objective (always), then location/next step and, briefly, control hints.
    this.guideDetails = document.createElement('span');
    this.guidePrimary = document.createElement('span'); this.guidePrimary.className = 'guide-primary'; this.guidePrimary.textContent = guide.textContent;
    this.guideNav = document.createElement('span'); this.guideNav.className = 'guide-nav';
    Object.assign(this.guidePrimary.style, { display: 'block', font: 'bold 15px Arial, sans-serif', color: '#e3fbff' });
    Object.assign(this.guideNav.style, { display: 'block', font: '13px Arial, sans-serif', color: '#9fc6d6', marginTop: '4px' });
    this.guideDetails.append(this.guidePrimary, this.guideNav);
    this.guideSummary = document.createElement('span'); this.guideSummary.id = 'cockpit-objective'; this.guideSummary.hidden = true;
    this.guideSummary.textContent = this.game.levelManager.currentLevel?.combat ? 'COMBAT TRAINING · CLEAR DRONES' : 'FLIGHT TRAINING · CYAN DOORWAY';
    this.guideEscape = document.createElement('span'); this.guideEscape.id = 'escape-countdown'; this.guideEscape.hidden = true;
    this.guideEscape.setAttribute('role', 'timer'); this.guideEscape.setAttribute('aria-label', 'Reactor escape time remaining');
    Object.assign(this.guideEscape.style, { font: 'bold 18px monospace', marginTop: '6px', color: '#ffce77' });
    guide.replaceChildren(this.guideDetails, this.guideSummary, this.guideEscape);
    Object.assign(guide.style, { position: 'fixed', left: '50%', transform: 'translateX(-50%)',
      bottom: this.game?.diagnostics.enabled ? '150px' : '24px', width: 'min(640px, 85vw)',
      padding: '10px 16px', background: '#001624dd', border: '1px solid #45e5ed',
      borderRadius: '6px', color: '#cafaff', font: '14px Arial, sans-serif',
      textAlign: 'center', pointerEvents: 'none', zIndex: '100' });
    document.body.appendChild(guide);
    this.transientElements.add(guide);
    this.arenaGuide = guide;
    this.updateMissionUI();
    if (this.game.mission || this.game.anarchy) {
      const reticle = document.createElement('div');
      reticle.id = 'aim-reticle';
      reticle.textContent = '+';
      Object.assign(reticle.style, { position: 'fixed', left: '50%', top: '50%', transform: 'translate(-50%, -50%)',
        color: '#cafaff', opacity: '0.85', font: '20px monospace', pointerEvents: 'none', zIndex: '90' });
      document.body.appendChild(reticle);
      this.transientElements.add(reticle);
    }
  }

  updateShipView(aim) {
    const values = this.game?.settings.values;
    if (!values) return;
    const hud = document.getElementById('hud-container');
    if (hud) hud.style.visibility = values.showHUD ? 'visible' : 'hidden';
    if (hud) hud.style.display = values.cameraView === 'cockpit' ? 'none' : 'flex';
    // Outside the cockpit, radio messages go below the weapons and ammunition, not over them.
    const commsKey = `${values.cameraView}|${values.showHUD}|${this.comms?.showing?.text ?? ''}|${globalThis.innerHeight}`;
    if (this.comms && commsKey !== this.commsKey) {
      this.commsKey = commsKey;
      const below = values.cameraView !== 'cockpit' && values.showHUD ? this.hudElements.weaponSystem?.getBoundingClientRect().bottom : 0;
      this.comms.place(below ? below + 12 : 186);
    }
    const playing = this.game.session.phase === 'playing';
    this.navigationDisplay.update(this.gameState, this.game.spaceship, this.game.exploration,
      this.game.levelManager.interaction?.closedConnections ?? new Set(), playing, values.cameraView === 'cockpit', values.showHUD);
    if (this.arenaGuide && this.arenaGuide.dataset.view !== values.cameraView) {
      const cockpit = values.cameraView === 'cockpit';
      this.arenaGuide.dataset.view = values.cameraView;
      Object.assign(this.arenaGuide.style, { bottom: cockpit ? 'auto' : this.game?.diagnostics.enabled ? '150px' : '24px',
        top: cockpit ? '16px' : 'auto', font: cockpit ? '12px/1.5 monospace' : '14px Arial, sans-serif',
        padding: cockpit ? '6px 12px' : '10px 16px', width: cockpit ? 'fit-content' : 'min(640px, 85vw)', maxWidth: cockpit ? '78vw' : 'none',
        background: cockpit ? '#0b171bd9' : '#001624dd', borderRadius: cockpit ? '2px' : '6px' });
      if (this.guideSummary) this.guideSummary.hidden = !cockpit;
      if (this.guideDetails) Object.assign(this.guideDetails.style, cockpit
        ? { position: 'absolute', top: '0', left: '0', width: '1px', height: '1px', overflow: 'hidden', clipPath: 'inset(50%)' }
        : { position: 'static', width: 'auto', height: 'auto', overflow: 'visible', clipPath: 'none' });
    }
    const reticle = document.getElementById('aim-reticle');
    if (reticle) {
      reticle.style.visibility = values.showHUD ? 'visible' : 'hidden';
      reticle.style.left = `${aim ? (aim.x + 1) * 50 : 50}%`;
      reticle.style.top = `${aim ? (1 - aim.y) * 50 : 50}%`;
    }
    if (!this.shipStatus) {
      this.shipStatus = document.createElement('aside'); this.shipStatus.id = 'ship-view-status';
      this.shipStatus.setAttribute('aria-label', 'Ship systems');
      Object.assign(this.shipStatus.style, { position: 'fixed', right: '16px', top: '45%', zIndex: '90',
        color: '#b5dfe8', background: '#061925bf', padding: '8px 12px', borderRight: '2px solid #68c7d3',
        font: '11px/1.8 monospace', whiteSpace: 'pre', pointerEvents: 'none' });
      document.body.appendChild(this.shipStatus);
    }
    this.shipStatus.hidden = this.game.session.phase !== 'playing';
    const cockpit = values.cameraView === 'cockpit';
    if (this.shipStatus.dataset.view !== values.cameraView) {
      this.shipStatus.dataset.view = values.cameraView;
      Object.assign(this.shipStatus.style, { top: cockpit ? 'auto' : '45%', bottom: cockpit ? '8px' : 'auto',
        right: cockpit ? 'auto' : '16px', left: cockpit ? '50%' : 'auto', transform: cockpit ? 'translateX(-50%)' : 'none',
        padding: cockpit ? '3px 8px' : '8px 12px', borderRight: cockpit ? 'none' : '2px solid #68c7d3',
        fontSize: cockpit ? '10px' : '11px', background: cockpit ? '#0b171bc9' : '#061925bf' });
    }
    // Show the player's current primary key for each shortcut (the defaults read C/L/H/M).
    const bindings = this.game.controls?.values?.bindings;
    const key = (action, fallback) => {
      const code = bindings ? bindings[action]?.[0] : fallback;
      return code ? keyLabel(code).toUpperCase() : '—';
    };
    const [C, L, H, M] = [key('cameraView', 'KeyC'), key('headlights', 'KeyL'), key('showHUD', 'KeyH'), key('map', 'KeyM')];
    const text = cockpit ? `COCKPIT VIEW · ${C} CAMERA · ${L} LIGHTS ${values.headlights ? 'ON' : 'OFF'} · ${H} HUD ${values.showHUD ? 'ON' : 'OFF'} · ${M} MAP`
      : `${C} · ${values.cameraView === 'hud' ? 'HUD VIEW' : 'EXTERNAL VIEW'}\n${L} · LIGHTS ${values.headlights ? 'ON' : 'OFF'}\n${H} · HUD ${values.showHUD ? 'ON' : 'OFF'}\n${M} · EXPLORED MAP`;
    if (this.shipStatus.textContent !== text) this.shipStatus.textContent = text;
  }

  updateMissionUI() {
    if (this.game?.anarchy && this.arenaGuide) { this.updateAnarchyUI(this.game.anarchy); return; }
    const mission = this.game?.mission;
    if (!mission || !this.arenaGuide) return;
    const level = this.game.levelManager.currentLevel;
    if (level.sourceDocument !== this.mineGuide?.document) this.mineGuide = level.sourceDocument ? new MineGuide(level.sourceDocument) : null;
    const interaction = this.game.levelManager.interaction;
    const navigation = this.mineGuide?.describe(this.game.spaceship.group.position, mission.activatedDevices, interaction?.closedConnections ?? new Set());
    const destination = ['mine-link', 'relay-gate'].includes(level.id) ? 'in the upper green chamber (ceiling hatch · Space up / Shift down)' : level.sourceDocument ? 'at the marked exit' : 'at the far end';
    const status = mission.ready ? `EXIT READY · Fly into the green ring ${destination}`
      : `${mission.requiredIds.size ? `Neutralize drones ${mission.defeats.size}/${mission.requiredIds.size}` : 'Reach extraction'} · Exit locked`;
    const device = this.game.levelManager.interaction?.nearest(this.game.spaceship.group.position);
    const reactors = interaction?.reactors ?? [];
    const reactorStatus = reactors.filter(core => core.health > 0).map(core => ` · CORE ${core.health}/${core.device.health ?? 100}`).join('');
    const systemName = reactors.length ? 'Systems' : 'Relays';
    const relay = mission.requiredDeviceIds.size ? ` · ${systemName} ${mission.activatedDevices.size}/${mission.requiredDeviceIds.size}` : '';
    const relayHint = mission.requiredDeviceIds.size ? (device ? ` · ${this.boundKey('interact', 'KeyR')}: activate ${device.label}` : mission.activatedDevices.size < mission.requiredDeviceIds.size ?
        level.id === 'relay-gate' ? ` · Cyan relay: lower blue return chamber · ${this.boundKey('interact', 'KeyR')} activates nearby` : reactors.length ? ` · Cyan: ${this.boundKey('interact', 'KeyR')} activates · Orange reactor: shoot the core` : ` · Find a cyan relay · ${this.boundKey('interact', 'KeyR')} activates nearby` : ' · Linked doors unlocked') : '';
    const lockedHint = mission.ready ? '' : ` · Amber ring ${destination}`;
    const doors = level.sourceDocument?.formatVersion >= 8 ? ' · Striped doors: shoot to open' : '';
    const remaining = mission.remainingEscapeMs(this.game.session.timeMs);
    const trigger = mission.definition.escape ? level.devices?.find(candidate => candidate.id === mission.definition.escape?.triggerDeviceId) : undefined;
    const escapeHint = mission.definition.escape && remaining === null ? ` · ${trigger?.label ?? 'Reactor control'} starts the escape countdown after other objectives are clear` : '';
    if (this.guideEscape) {
      this.guideEscape.hidden = remaining === null;
      this.guideEscape.style.display = remaining === null ? 'none' : 'block';
      if (remaining !== null) {
        const seconds = Math.ceil(remaining / 1000), time = `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
        const countdown = `REACTOR CRITICAL · ESCAPE ${time}`;
        if (this.guideEscape.textContent !== countdown) this.guideEscape.textContent = countdown;
        this.guideEscape.style.color = seconds <= 10 ? '#ff5544' : seconds <= 30 ? '#ff9a55' : '#ffce77';
        // Last ten seconds: bigger and blinking (steady with reduced motion).
        this.guideEscape.classList.toggle('critical', seconds <= 10);
      }
    }
    const extras = this.game?.missionStatus ? optionalSummary(this.game.missionStatus()) : '';
    const primary = `${level.name.toUpperCase()} · ${status}${relay}${reactorStatus}${extras ? ` · ${extras}` : ''}`;
    // Control hints only for the first seconds of an attempt; the pause menu keeps the full picture.
    const hints = this.game.session.timeMs < GUIDE_HINT_MS
      ? ` · Click/${this.boundKey('fire', 'KeyF')} fire${doors} · Mouse/arrows aim · Orange: ammo · Green: repair · Esc pause` : '';
    const team = this.game.online?.coopState ? `CO-OP · ${this.game.online.status()} · ` : this.game.coop ? `CO-OP · Team lives ${this.game.coop.lives} · ` : '';
    const nav = `${team}${[relayHint, lockedHint, navigation ? ` · ${navigation}` : '', escapeHint].join('').replace(/^ · /, '')}${relayHint || lockedHint || navigation || escapeHint ? ' · ' : ''}${this.boundKey('missionLog', 'KeyJ')}: mission log${hints}`;
    if (this.guidePrimary && this.guidePrimary.textContent !== primary) this.guidePrimary.textContent = primary;
    if (this.guideNav && this.guideNav.textContent !== nav) this.guideNav.textContent = nav;
    if (this.guideSummary) {
      const objective = mission.ready ? 'EXIT READY' : mission.activatedDevices.size < mission.requiredDeviceIds.size
        ? `${systemName.toUpperCase()} ${mission.activatedDevices.size}/${mission.requiredDeviceIds.size}` : `DRONES ${mission.defeats.size}/${mission.requiredIds.size}`;
      const summary = `${level.name.toUpperCase()} · ${objective}${reactorStatus}${extras ? ` · ${extras.toUpperCase()}` : ''}${device ? ` · ${this.boundKey('interact', 'KeyR')}: ${device.label}` : ''}`;
      if (this.guideSummary.textContent !== summary) this.guideSummary.textContent = summary;
    }
    this.arenaGuide.style.borderColor = mission.ready ? '#45ff96' : '#ffb343';
  }

  /** How to burn fusion boost, for prompts: the boost key and the controller trigger. */
  boostKeyLabel() { return `${this.boundKey('boost', 'KeyB')} / LT`; }

  /** The player's current primary key label for an action. @param {string} action @param {string} fallback */
  boundKey(action, fallback) {
    const code = this.game?.controls?.values?.bindings?.[action]?.[0] ?? (this.game?.controls ? null : fallback);
    return code ? keyLabel(code) : 'unbound';
  }

  resetSessionUI() {
    this.comms?.clear();
    this.navigationDisplay?.reset();
    this.settingsDialog?.close(false);
    for (const timer of this.presentationTimers) clearTimeout(timer);
    this.presentationTimers.clear();
    for (const element of this.transientElements) element.remove();
    this.transientElements.clear();
    if (this.messages) this.messages.items = [];
    this.messageColumn = null; // The column was a transient element.
    this.arenaGuide = null;
    this.guideDetails = this.guideSummary = this.guidePrimary = this.guideNav = null;
    this.guideEscape = null;
    this.mineGuide = null;
    this.hidePauseMenu();
    this.resultScreen?.remove();
    this.resultScreen = null;
    this.levelSelectMenu?.remove();
    this.levelSelectMenu = null;
    if (this.hudElements.gameOverDisplay) this.hudElements.gameOverDisplay.style.display = 'none';
  }

  presentationSchedule(callback, delay) {
    const timer = setTimeout(() => { this.presentationTimers.delete(timer); callback(); }, delay);
    this.presentationTimers.add(timer);
  }

  /** Visual hit cues are on unless the player turned them off in Settings. */
  hitCuesOn() { return this.game?.settings?.values.hitCues !== false && typeof document?.createElement === 'function'; }

  /** A hit marker around the crosshair: four ticks for a hit, amber off heavy armour,
   * red and bigger on a kill. Shows without sound. @param {{kill?: boolean, armored?: boolean}} [result] */
  showHitMarker({ kill = false, armored = false } = {}) {
    if (!this.hitCuesOn()) return;
    let marker = document.getElementById('hit-marker');
    if (!marker) {
      marker = document.createElement('div');
      marker.id = 'hit-marker'; marker.setAttribute('aria-hidden', 'true');
      Object.assign(marker.style, { position: 'fixed', left: '50%', top: '50%', width: '46px', height: '46px', pointerEvents: 'none', zIndex: '95', opacity: '0',
        filter: 'drop-shadow(0 0 1px #000) drop-shadow(0 0 1px #000)' });
      for (const angle of [45, 135, 225, 315]) {
        const tick = document.createElement('span');
        Object.assign(tick.style, { position: 'absolute', left: '50%', top: '50%', width: '4px', height: '12px', borderRadius: '2px', background: 'currentColor',
          transform: `translate(-50%, -50%) rotate(${angle}deg) translateY(-17px)` });
        marker.appendChild(tick);
      }
      document.body.appendChild(marker);
      this.transientElements.add(marker);
    }
    marker.style.color = kill ? '#ff4d4d' : armored ? '#ffb347' : '#ffffff';
    const size = kill ? 1.5 : 1, duration = kill ? 360 : 180;
    marker.getAnimations?.().forEach(animation => animation.cancel());
    marker.animate?.([{ opacity: 1, transform: `translate(-50%, -50%) scale(${size * 0.8})` }, { opacity: 1, transform: `translate(-50%, -50%) scale(${size})`, offset: 0.3 }, { opacity: 0, transform: `translate(-50%, -50%) scale(${size * 1.1})` }],
      { duration, easing: 'ease-out' });
  }

  /** You were hit: a coloured glow on the screen edge facing where the hit came from (in
   * the colour of what hit you), over a faint shield rim all round. Without a direction
   * the rim alone shows. @param {{from?: {x: number, y: number, z: number}, color?: number}} [source] */
  hitFlash({ from, color } = {}) {
    if (!this.hitCuesOn()) { this.flash('rgba(255, 0, 0, 0.18)'); return; }
    const now = performance.now();
    // A directional flash already shown for this hit wins over the fallback without one.
    if (!from && now - (this.lastDirectionalHit ?? -1e9) < 300) return;
    if (from) this.lastDirectionalHit = now;
    const rgb = Number.isFinite(color) ? [(color >> 16) & 255, (color >> 8) & 255, color & 255] : [255, 60, 40];
    // Keep dark colours visible: lift them toward a bright version of themselves.
    const peak = Math.max(...rgb, 1), lift = peak < 160 ? 160 / peak : 1;
    const [r, g, b] = rgb.map(value => Math.min(255, Math.round(value * lift)));
    const rim = `radial-gradient(ellipse at center, transparent 62%, rgba(${r}, ${g}, ${b}, 0.28) 100%)`;
    let layers = rim;
    const ship = this.game?.spaceship?.group;
    if (from && ship) {
      const local = ship.position.clone().set(from.x, from.y, from.z).sub(ship.position).applyQuaternion(ship.quaternion.clone().invert());
      const sideways = Math.hypot(local.x, local.y);
      if (sideways > 0.15 * Math.abs(local.z) || local.z > 0) {
        // Screen direction toward the source; straight behind shows at the bottom edge.
        const angle = sideways > 1e-3 ? Math.atan2(-local.y, local.x) : Math.PI / 2;
        const x = 50 + 50 * Math.cos(angle), y = 50 + 50 * Math.sin(angle);
        layers = `radial-gradient(ellipse 38% 48% at ${x.toFixed(1)}% ${y.toFixed(1)}%, rgba(${r}, ${g}, ${b}, 0.75) 0%, rgba(${r}, ${g}, ${b}, 0.3) 40%, transparent 72%), ${rim}`;
      } else layers = `radial-gradient(ellipse at center, transparent 50%, rgba(${r}, ${g}, ${b}, 0.45) 100%)`;
    }
    let overlay = document.getElementById('hit-flash');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'hit-flash'; overlay.setAttribute('aria-hidden', 'true');
      Object.assign(overlay.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '900', opacity: '0' });
      document.body.appendChild(overlay);
      this.transientElements.add(overlay);
    }
    overlay.style.background = layers;
    overlay.dataset.color = `${r},${g},${b}`;
    overlay.getAnimations?.().forEach(animation => animation.cancel());
    overlay.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: 450, easing: 'ease-out', fill: 'forwards' });
  }

  flash(color) {
    const element = document.createElement('div');
    Object.assign(element.style, { position: 'fixed', inset: '0', background: color,
      pointerEvents: 'none', zIndex: '900' });
    document.body.appendChild(element);
    this.transientElements.add(element);
    element.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: 600, fill: 'forwards' });
    this.presentationSchedule(() => { element.remove(); this.transientElements.delete(element); }, 600);
  }

  showResult(title, message, actions) {
    this.resultScreen?.remove();
    installTheme();
    const overlay = document.createElement('div');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-label', title);
    overlay.className = 'result-screen';
    Object.assign(overlay.style, { position: 'fixed', inset: '0', zIndex: '1000', background: 'rgba(2, 6, 10, 0.9)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', boxSizing: 'border-box' });
    const panel = document.createElement('div');
    panel.className = 'dk-panel';
    Object.assign(panel.style, { width: 'min(780px, 100%)', maxHeight: 'calc(100dvh - 32px)', overflowY: 'auto', padding: '26px 30px',
      display: 'grid', gap: '16px', justifyItems: 'center', textAlign: 'center' });
    const heading = document.createElement('h1');
    heading.textContent = title;
    Object.assign(heading.style, { margin: '0', font: '400 clamp(28px, 4.6vw, 42px)/1.05 var(--dk-heading)', letterSpacing: '0.04em', color: '#e9fbff',
      textShadow: '0 0 14px rgba(34, 211, 238, 0.55)' });
    const description = document.createElement('p');
    description.textContent = message;
    Object.assign(description.style, { whiteSpace: 'pre-line', margin: '0', maxWidth: '64ch', font: '400 17px/1.55 var(--dk-font)', color: '#bfe6f0' });
    const keys = document.createElement('div');
    Object.assign(keys.style, { display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '10px', marginTop: '4px' });
    actions.forEach(([label, action], index) => {
      // The first action is the one the screen leads to (next mission, retry, launch).
      const button = createKey(label, { variant: index === 0 ? 'primary' : null });
      button.style.minWidth = '148px';
      button.addEventListener('click', action);
      keys.appendChild(button);
    });
    panel.append(heading, description, keys);
    overlay.appendChild(panel);
    this.resultScreen = overlay;
    document.body.appendChild(overlay);
  }

  /** Pre-mission briefing for a user campaign mission.
   * @param {{campaignName: string, index: number, total: number, levelName: string, briefing: string, opening?: string}} info
   * @param {() => void} launch @param {() => void} back */
  showCampaignBriefing(info, launch, back) {
    const lines = [`${info.campaignName} · Mission ${info.index + 1} of ${info.total}`];
    if (info.opening) lines.push('', info.opening);
    if (info.briefing) lines.push('', info.briefing);
    this.showResult(`${missionLabel(info.index).toUpperCase()} · ${info.levelName}`, lines.join('\n'), [['LAUNCH MISSION', launch], ['BACK TO MY LEVELS', back]]);
    this.resultScreen?.querySelector('button')?.focus();
  }

  showCompletion(hasNext, progress = null, campaignProgress = null) {
    if (this.game.online) { this.showOnlineMissionResult('TEAM EXTRACTED', 'Every living pilot made it out.'); return; }
    const actions = [];
    if (hasNext) actions.push(['NEXT MISSION', () => this.game.nextMission()]);
    if (this.game?.lastCredits) actions.push(['HANGAR', () => openHangar(this.game.hangar)]);
    actions.push(['REPLAY MISSION', () => this.game.restartLevel()],
      campaignProgress ? ['MY LEVELS', () => this.game.showUserLevels()] : ['SELECT MISSION', () => this.game.showLevelSelection()]);
    const lines = [`Score: ${this.gameState.score} (includes 1,000 completion bonus)`];
    const story = this.game?.lastStorySummary;
    if (story && (story.logsTotal || story.survivorsTotal)) {
      lines.push([story.survivorsTotal ? `Survivors rescued: ${story.rescued}/${story.survivorsTotal}` : '',
        story.logsTotal ? `Data logs: ${story.logsFound}/${story.logsTotal}` : ''].filter(Boolean).join(' · '));
    }
    const daily = this.game?.lastDaily;
    if (daily) {
      lines.unshift(`DAILY CHALLENGE · ${daily.challenge.dayKey} · ${daily.challenge.modifier.label}`);
      lines.push(`Best today: ${formatMissionTime(daily.record.timeMs)}${daily.newBest ? ' · NEW DAILY BEST' : ''} · Runs today: ${daily.record.runs} · Streak: ${daily.streak} day${daily.streak === 1 ? '' : 's'}`);
    }
    // Debrief: ghost comparison, combat, what hurt you, secrets, and one next goal.
    if (this.game?.lastDebrief?.length) lines.push(...this.game.lastDebrief.slice(0, -1));
    const credits = this.game?.lastCredits;
    if (credits) lines.push(`+${credits.earned} credits · ${credits.total} in the hangar`, creditBreakdown(credits), ...(credits.haul ? [credits.haul] : []));
    const rating = this.game?.lastRating;
    if (rating) {
      lines.unshift(`Par ${formatMissionTime(rating.parMs)}`);
    }
    const goal = this.game?.lastDebrief?.at(-1) ?? (rating?.next ? `NEXT GOAL: ${rating.next}` : null);
    /** What the pilot wants to know first. @type {string[]} */ const highlights = progress?.newBestMedal ? ['NEW BEST MEDAL'] : [];
    if (progress) {
      const record = progress.record;
      lines.push(`Difficulty: ${progress.difficulty.label}`);
      lines.push(`Best: ${formatMissionTime(record.bestTimeMs)} · Best score: ${record.bestScore}`);
      highlights.push(...[progress.newBestTime && 'NEW BEST TIME', progress.newBestScore && 'NEW BEST SCORE',
        progress.newHardestDifficulty && `FIRST ${progress.difficulty.label.toUpperCase()} CLEAR`].filter(Boolean));
      lines.push(progress.completed === progress.total ? `Campaign complete: ${progress.total} of ${progress.total} missions`
        : `Campaign progress: ${progress.completed} of ${progress.total} missions`);
      lines.push(progress.saved ? 'Progress saved' : 'Browser storage unavailable: progress is kept for this visit only');
    }
    if (campaignProgress) {
      lines.push(campaignProgress.completed === campaignProgress.total ? `${campaignProgress.name} complete: ${campaignProgress.total} of ${campaignProgress.total} missions`
        : `${campaignProgress.name}: ${campaignProgress.completed} of ${campaignProgress.total} missions`);
      if (!campaignProgress.saved) lines.push('Browser storage unavailable: campaign progress is kept for this visit only');
    }
    this.showResult('MISSION COMPLETE', lines.join('\n'), actions);
    if (rating) this.addResultHeadline(`${MEDAL_ICONS[rating.medal]} ${MEDAL_LABELS[rating.medal].toUpperCase()} MEDAL`, formatMissionTime(rating.timeMs), rating.medal, highlights);
    if (goal) this.addResultGoal(goal);
  }

  /** The medal and time, large, between the title and the details.
   * @param {string} medal @param {string} time @param {string} kind @param {string[]} highlights */
  addResultHeadline(medal, time, kind, highlights) {
    const color = /** @type {Record<string, string>} */ ({ gold: '#ffd75e', silver: '#dbe7ee', bronze: '#e8a26a' })[kind] ?? '#e9fbff';
    const row = document.createElement('div'); row.className = 'result-medal';
    Object.assign(row.style, { display: 'grid', gap: '6px', justifyItems: 'center' });
    const line = document.createElement('div'); line.textContent = `${medal} · ${time}`;
    Object.assign(line.style, { font: '700 clamp(22px, 3.4vw, 30px)/1.15 var(--dk-font)', letterSpacing: '0.06em', color });
    row.append(line);
    if (highlights.length) {
      const news = document.createElement('div'); news.textContent = highlights.join(' · ');
      Object.assign(news.style, { font: '700 15px/1.3 var(--dk-font)', letterSpacing: '0.1em', color: '#7dffb0' });
      row.append(news);
    }
    this.resultScreen?.querySelector('h1')?.after(row);
  }

  /** One thing to aim for next, set apart just above the buttons. @param {string} goal */
  addResultGoal(goal) {
    const line = document.createElement('div'); line.className = 'result-goal'; line.textContent = goal;
    Object.assign(line.style, { font: '600 17px/1.4 var(--dk-font)', color: '#ffd08a', border: '1px solid #7a5a22', borderRadius: '4px', background: '#1d1608', padding: '8px 16px' });
    this.resultScreen?.querySelector('p')?.after(line);
  }

  /** The campaign epilogue, before the mission results.
   * @param {{title: string, text: string}} ending @param {() => void} next */
  showEpilogue(ending, next) {
    this.showResult(ending.title, ending.text, [['CONTINUE', next]]);
    if (this.resultScreen) this.resultScreen.dataset.epilogue = 'true';
    this.resultScreen?.querySelector('button')?.focus();
  }

  /** Add the server leaderboard under the result once it arrives. @param {string[]} lines */
  appendResultLines(lines) {
    if (!lines.length || !this.resultScreen) return;
    const board = document.createElement('p');
    board.className = 'result-leaderboard';
    board.textContent = lines.join('\n');
    Object.assign(board.style, { whiteSpace: 'pre-line', textAlign: 'center', margin: '0 16px', color: '#ffe08a', fontFamily: 'monospace' });
    this.resultScreen.querySelector('p')?.after(board);
  }

  /** The guide bar during Anarchy: your frags, the leader, the clock and respawn.
   * @param {import('../core/AnarchyMatch.js').default} match */
  updateAnarchyUI(match) {
    const game = this.game, local = game.gameState.localPilot, me = match.standing(local.id), leader = match.standings()[0];
    const nameOf = /** @param {string} id */ id => match.names?.get(id) ?? id;
    const left = Math.max(0, Math.ceil((match.rules.timeLimitMs - game.session.timeMs) / 1000));
    const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    const lead = leader && leader.id !== local.id ? ` · Leader ${nameOf(leader.id)} ${leader.frags}` : leader ? ' · You lead' : '';
    const primary = `ANARCHY · ${me.frags}/${match.rules.fragLimit} frags · ${me.deaths} deaths${lead} · ${clock}`;
    const respawn = match.respawns.get(local.id);
    const nav = respawn !== undefined ? `Respawning in ${Math.max(0, Math.ceil((respawn - game.session.timeMs) / 1000))}s`
      : game.online ? `ONLINE · ${game.online.status()} · ${game.gameState.pilots.length} pilot${game.gameState.pilots.length === 1 ? '' : 's'} · Esc for menu`
      : `${game.gameState.pilots.length} pilots · Repairs in the corners · Weapons on the gantries, crane deck and slag pit`;
    if (this.guidePrimary && this.guidePrimary.textContent !== primary) this.guidePrimary.textContent = primary;
    if (this.guideNav && this.guideNav.textContent !== nav) this.guideNav.textContent = nav;
    if (this.guideSummary && this.guideSummary.textContent !== primary) this.guideSummary.textContent = primary;
    this.arenaGuide.style.borderColor = respawn !== undefined ? '#ff7755' : '#9ce5ed';
  }

  /** Final Anarchy standings. @param {readonly {id: string, frags: number, deaths: number}[]} standings
   * @param {string | null} winnerId @param {string} localId */
  showAnarchyResult(standings, winnerId, localId) {
    const names = this.game.anarchy?.names, nameOf = /** @param {string} id */ id => names?.get(id) ?? id;
    const lines = standings.map((entry, index) => `${index + 1}. ${entry.id === localId ? `${nameOf(entry.id)} (you)` : nameOf(entry.id)} · ${entry.frags} frags · ${entry.deaths} deaths`);
    const title = winnerId === localId ? 'YOU WIN THE MATCH' : winnerId ? `${nameOf(winnerId).toUpperCase()} WINS` : 'MATCH OVER';
    if (this.game.online) {
      lines.push('', `Room ${this.game.online.room} · The rematch starts automatically in a few seconds.`);
      this.showResult(title, lines.join('\n'), [['LEAVE ROOM', () => this.game.showMainMenu()]]);
      return;
    }
    this.showResult(title, lines.join('\n'), [
      ['REMATCH', () => this.game.restartLevel()], ['SELECT MISSION', () => this.game.showLevelSelection()],
    ]);
  }

  showSessionError(error) {
    this.showResult('UNABLE TO CONTINUE', error.message || String(error), [
      ['RETRY MISSION', () => this.game.restartLevel()], ['MAIN MENU', () => this.game.showMainMenu()],
    ]);
  }

  updateHUD() {
    // Update health bar
    const healthPercent =
      (this.gameState.playerHealth / this.gameState.maxPlayerHealth) * 100;
    if (healthPercent > 30) this.hudElements.healthBar.style.animation = '';
    this.hudElements.healthBar.style.width = `${healthPercent}%`;
    this.hudElements.healthPercentage.textContent = `${Math.floor(
      healthPercent
    )}%`;

    // Change color based on health level
    if (healthPercent > 60) {
      this.hudElements.healthBar.style.background =
        'linear-gradient(to right, #00ff88, #00ddff)';
      this.hudElements.healthPercentage.style.color = '#00ff88';
    } else if (healthPercent > 30) {
      this.hudElements.healthBar.style.background =
        'linear-gradient(to right, #ffaa00, #ffdd00)';
      this.hudElements.healthPercentage.style.color = '#ffdd00';
    } else {
      this.hudElements.healthBar.style.background =
        'linear-gradient(to right, #ff0044, #ff6600)';
      this.hudElements.healthPercentage.style.color = '#ff6600';
      // Add pulsing effect when health is low
      this.hudElements.healthBar.style.animation = 'healthPulse 0.8s infinite';
    }

    this.updateBoostGauge();

    // Update score
    this.hudElements.scoreDisplay.textContent = `${this.gameState.score}`;
    this.updateMissionUI();
  }

  /** Fusion boost: fuel level, and a glow while it burns. */
  updateBoostGauge() {
    const ship = this.game?.spaceship, bar = this.hudElements.boostBar;
    if (!ship || !bar) return;
    const fuel = Math.round(ship.boostFuel ?? 0);
    bar.style.width = `${fuel}%`;
    this.hudElements.boostValue.textContent = `${fuel}%`;
    this.hudElements.boostLabel.textContent = ship.boosting ? 'FUSION · BURNING' : `FUSION BOOST · ${this.boostKeyLabel()}`;
    this.hudElements.boostGauge.style.boxShadow = ship.boosting
      ? '0 0 16px rgba(255, 150, 40, 0.9), inset 0 0 12px rgba(255, 120, 0, 0.5)' : '0 0 8px rgba(255, 130, 40, 0.35), inset 0 0 10px rgba(200, 80, 0, 0.2)';
  }

  // Update enemy count display
  updateEnemyCount(destroyedCount, totalCount) {
    if (!this.hudElements.enemyCountDisplay) {
      // Create enemy count display if it doesn't exist
      const enemyCountDisplay = document.createElement('div');
      enemyCountDisplay.id = 'enemy-count-display';
      enemyCountDisplay.style.fontSize = '18px';
      enemyCountDisplay.style.fontWeight = 'bold';
      enemyCountDisplay.style.marginTop = '10px';
      enemyCountDisplay.style.textShadow = '0 0 5px rgba(0, 0, 0, 0.7)';
      enemyCountDisplay.style.color = '#ff6600';

      const hudContainer = document.getElementById('hud-container');
      if (hudContainer) {
        hudContainer.appendChild(enemyCountDisplay);
      } else {
        document.body.appendChild(enemyCountDisplay);
      }

      this.hudElements.enemyCountDisplay = enemyCountDisplay;
    }

    // Update the display with current counts
    if (this.hudElements.enemyCountDisplay) {
      if (this.game?.levelManager.currentLevel?.kind === 'arena' && !this.game.levelManager.currentLevel.combat && !this.game.isEndlessMode) {
        this.hudElements.enemyCountDisplay.textContent = 'FLIGHT PRACTICE';
        this.hudElements.enemyCountDisplay.style.color = '#45e5ed';
        return;
      }
      this.hudElements.enemyCountDisplay.textContent = `ENEMIES: ${destroyedCount}/${totalCount}`;

      // Change color based on progress
      const percentComplete = (destroyedCount / totalCount) * 100;
      if (percentComplete < 33) {
        this.hudElements.enemyCountDisplay.style.color = '#ff6600'; // Red-orange when just starting
      } else if (percentComplete < 66) {
        this.hudElements.enemyCountDisplay.style.color = '#ffdd00'; // Yellow when halfway done
      } else if (percentComplete < 100) {
        this.hudElements.enemyCountDisplay.style.color = '#00ffaa'; // Cyan-green when almost done
      } else {
        this.hudElements.enemyCountDisplay.style.color = '#00ff00'; // Bright green when complete
      }
    }
  }

  /** The quick-chat strip: numbered phrases; the next number key sends one.
   * @param {readonly string[]} phrases */
  showQuickChat(phrases) {
    this.quickChat?.remove();
    const strip = document.createElement('aside');
    strip.id = 'quick-chat'; strip.setAttribute('aria-label', 'Quick-chat');
    Object.assign(strip.style, { position: 'fixed', left: '16px', top: '50%', transform: 'translateY(-50%)', zIndex: '150', padding: '10px 14px',
      background: '#001624e6', border: '1px solid #45e5ed', borderRadius: '6px', color: '#e3fbff', font: '14px Arial, sans-serif', lineHeight: '1.6', pointerEvents: 'none' });
    const title = document.createElement('strong'); title.textContent = 'QUICK-CHAT · press a number'; title.style.display = 'block';
    strip.append(title, ...phrases.map((phrase, index) => { const line = document.createElement('div'); line.textContent = `${index + 1}  ${phrase}`; return line; }));
    const close = document.createElement('small'); close.textContent = `${this.boundKey('quickChat', 'KeyT')} or L3 closes · Controller: D-pad ↑→↓← then A B X Y = 1–8`; close.style.color = '#9fc6d6';
    strip.append(close);
    document.body.appendChild(strip);
    this.transientElements.add(strip);
    this.quickChat = strip;
  }

  hideQuickChat() { this.quickChat?.remove(); this.quickChat = null; }

  /** Online co-op result: the server restarts the mission by itself.
   * @param {string} title @param {string} detail */
  showOnlineMissionResult(title, detail) {
    const online = this.game.online;
    this.showResult(title, `${detail}\n\nRoom ${online?.room ?? ''} · The mission restarts automatically in a few seconds.`, [['LEAVE ROOM', () => this.game.showMainMenu()]]);
  }

  showGameOver() {
    if (this.game.online) { this.showOnlineMissionResult('MISSION FAILED', 'The whole team is down and no lives are left.'); return; }
    const meltdown = this.game?.failureReason === 'reactor';
    this.hudElements.gameOverDisplay.querySelector('h2').textContent = meltdown ? 'REACTOR MELTDOWN' : 'SYSTEM FAILURE';
    // Below the score, in smaller type: what went wrong and (after a meltdown) what would help.
    const summary = meltdown ? meltdownSummary({ ...(this.game?.lastMeltdown ?? {}), boostKey: this.boostKeyLabel?.() ?? 'B' }) : null;
    const cause = meltdown ? null : failureCause(this.game?.runStats);
    this.hudElements.finalScore.textContent = `Final Score: ${this.gameState.score}`;
    const display = this.hudElements.gameOverDisplay;
    let detail = /** @type {HTMLElement | null} */ (display.querySelector('#failure-detail'));
    if (!detail) {
      detail = document.createElement('p'); detail.id = 'failure-detail';
      Object.assign(detail.style, { font: '15px/1.45 var(--dk-font, system-ui), sans-serif', color: '#ffd9cf', margin: '-14px 0 26px', whiteSpace: 'pre-line' });
      this.hudElements.finalScore.after(detail);
    }
    const lines = summary ? [summary.detail, summary.tip ? `TIP: ${summary.tip}` : ''] : [cause ?? ''];
    detail.textContent = lines.filter(Boolean).join('\n');
    detail.hidden = !detail.textContent;
    display.classList.toggle('meltdown', meltdown);
    display.style.display = 'block';
  }

  hideStartScreen() {
    if (this.startScreen) {
      this.startScreen.style.display = 'none';
    }
  }

  /** Show a short centre-screen notice. Notices stack in one column below the
   * objective strip, clear of the radio panel on the left, and a repeated text
   * refreshes rather than duplicates. `verticalOffset` is kept for older callers;
   * stacking now decides placement. */
  showMessage(message, duration = 2000, color = '#ffffff', verticalOffset = 0) {
    void verticalOffset;
    this.messages.push(String(message), duration, color);
  }

  /** @private */
  ensureMessageColumn() {
    if (this.messageColumn?.isConnected) return this.messageColumn;
    if (typeof document?.createElement !== 'function') return null;
    if (!document.getElementById('hud-message-style')) {
      const style = document.createElement('style'); style.id = 'hud-message-style';
      // The radio panel sits at left 16px, up to 280px wide. On narrow screens keep the
      // column between equal side margins that clear it; on wide screens centre 640px.
      style.textContent = `
        #hud-messages { position: fixed; top: 17%; left: 50%; transform: translateX(-50%); width: min(640px, calc(100vw - 32px));
          display: flex; flex-direction: column; align-items: center; gap: 6px; pointer-events: none; z-index: 150; }
        #hud-messages .hud-message { font: bold clamp(15px, 2vw, 24px)/1.25 system-ui, sans-serif; text-align: center; text-wrap: balance;
          text-shadow: 0 0 10px rgba(0,0,0,.85), 0 1px 2px #000; padding: 2px 10px; border-radius: 4px; background: #02090ecc;
          opacity: 1; transition: opacity .5s ease-in-out; }
        #hud-messages .hud-message.fading { opacity: 0; }
        @media (max-width: 1100px) { #hud-messages { top: 64px; width: auto; left: 312px; right: 16px; transform: none; } }
        @media (max-width: 760px) { #hud-messages { left: 16px; right: 16px; top: 56px; } #hud-messages .hud-message:nth-last-child(n+3) { display: none; } }`;
      document.head.append(style);
    }
    const column = document.createElement('div');
    column.id = 'hud-messages'; column.setAttribute('role', 'status'); column.setAttribute('aria-live', 'polite');
    document.body.append(column);
    this.transientElements.add(column);
    this.messageColumn = column;
    return column;
  }

  /** @private Draw the stack's current lines, reusing elements so fades animate. */
  renderMessages() {
    const column = this.ensureMessageColumn();
    if (!column) return;
    const items = this.messages.visible();
    const existing = new Map([...column.children].map(child => [/** @type {HTMLElement} */ (child).dataset.id, child]));
    const ordered = items.map(item => {
      let line = /** @type {HTMLElement | undefined} */ (existing.get(String(item.id)));
      if (!line) { line = document.createElement('div'); line.className = 'hud-message'; line.dataset.id = String(item.id); }
      line.textContent = item.text; line.style.color = item.color; line.classList.toggle('fading', item.fading);
      existing.delete(String(item.id));
      return line;
    });
    for (const stale of existing.values()) stale.remove();
    column.replaceChildren(...ordered);
    // The objective strip can wrap to two lines on narrow screens: start below it.
    column.style.top = '';
    const guide = this.arenaGuide?.isConnected ? this.arenaGuide.getBoundingClientRect() : null;
    if (guide && guide.height && guide.top < window.innerHeight / 2) {
      const top = column.getBoundingClientRect().top;
      if (top < guide.bottom + 8) column.style.top = `${Math.round(guide.bottom + 8)}px`;
    }
  }
}

export default UIManager;
