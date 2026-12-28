import { getLocale, type Locale } from './locale.ts';

export const EN_MESSAGES = {
  // Brand
  'brand.title': 'Chess3D: Sanctum Dichotomy',
  'brand.subtitle': "Wizard's Chess Arena",

  // Language switcher
  'lang.label': 'Language',
  'lang.en': 'EN',
  'lang.hu': 'HU',
  'lang.enFull': 'English',
  'lang.huFull': 'Magyar',
  'lang.switchAria': 'Switch language to {language}',

  // Common UI controls
  'common.close': 'Close',
  'common.cancel': 'Cancel',
  'common.confirm': 'Confirm',
  'common.save': 'Save',
  'common.delete': 'Delete',
  'common.reset': 'Reset',
  'common.retry': 'Retry',
  'common.back': 'Back',
  'common.next': 'Next',
  'common.start': 'Start',
  'common.continue': 'Continue',
  'common.loading': 'Loading...',
  'common.yes': 'Yes',
  'common.no': 'No',

  // Sides and pieces
  'color.white': 'White',
  'color.black': 'Black',
  'piece.king': 'King',
  'piece.queen': 'Queen',
  'piece.rook': 'Rook',
  'piece.bishop': 'Bishop',
  'piece.knight': 'Knight',
  'piece.pawn': 'Pawn',

  // Core chess states
  'chess.check': 'Check',
  'chess.checkmate': 'Checkmate',
  'chess.stalemate': 'Stalemate',
  'chess.draw': 'Draw',

  // AI difficulty labels
  'difficulty.beginner': 'Beginner',
  'difficulty.novice': 'Novice',
  'difficulty.apprentice': 'Apprentice',
  'difficulty.casual': 'Casual',
  'difficulty.tactical': 'Tactical',
  'difficulty.master': 'Master',
  'difficulty.grandmaster': 'Grandmaster',

  // Puzzle tier labels
  'puzzleTier.beginner': 'Beginner',
  'puzzleTier.tactical': 'Tactical',
  'puzzleTier.club': 'Club',
  'puzzleTier.master': 'Master',

  // Puzzle theme labels
  'puzzleTheme.mate_in_1': 'Mate in 1',
  'puzzleTheme.mate_in_2': 'Mate in 2',
  'puzzleTheme.mate_in_3': 'Mate in 3',
  'puzzleTheme.fork': 'Fork',
  'puzzleTheme.pin_skewer': 'Pin & Skewer',
  'puzzleTheme.sacrifice': 'Sacrifice',
  'puzzleTheme.discovered_attack': 'Discovered Attack',
  'puzzleTheme.deflection': 'Deflection',
  'puzzleTheme.promotion': 'Promotion',

  // Opening drill evaluation summaries
  'opening.eval.threeStars': 'Mastered! Flawless recall within par time.',
  'opening.eval.twoStarsOvertime':
    'Flawless recall! Beat the {parSeconds}s par time for ★★★.',
  'opening.eval.twoStarsStrong':
    'Strong recall! Complete with 0 hints and 0 mistakes within {parSeconds}s for ★★★.',
  'opening.eval.oneStar':
    'Line completed! Trim hints and mistakes for more stars.',
  'opening.eval.zeroStars':
    'Practice complete. Try again with 2 or fewer hints and mistakes to earn stars.',

  // Puzzle solve evaluation summaries
  'puzzle.eval.threeStars': 'Mastered! Flawless solve within par time.',
  'puzzle.eval.twoStarsOvertime':
    'Clean solve! Beat the {parSeconds}s par time for ★★★.',
  'puzzle.eval.twoStarsSolid':
    'Solid tactic! Solve with 0 hints and 0 mistakes within {parSeconds}s for ★★★.',
  'puzzle.eval.oneStar':
    'Puzzle solved! Trim hints and mistakes to earn more stars.',

  // Rank ladder labels
  'rank.pawn': 'Pawn',
  'rank.squire': 'Squire',
  'rank.knight': 'Knight',
  'rank.bishop': 'Bishop',
  'rank.rook': 'Rook',
  'rank.queen': 'Queen',
  'rank.sanctum_master': 'Sanctum Master',
  'rank.grandmaster': 'Grandmaster',

  // Dedication ladder labels
  'dedication.initiate': 'Initiate',
  'dedication.seeker': 'Seeker',
  'dedication.steadfast': 'Steadfast',
  'dedication.devoted': 'Devoted',
  'dedication.vanguard': 'Vanguard',
  'dedication.eternal': 'Eternal',

  // Goal track labels
  'goalTrack.arena': 'Arena',
  'goalTrack.tactics': 'Tactics',
  'goalTrack.openings': 'Openings',
  'goalTrack.dedication': 'Dedication',

  // Goal celebration messages
  'celebration.rankUp.badge': 'Rank Up',
  'celebration.rankUp.subtitle': 'Reached {minElo} Chess Elo',
  'celebration.dedicationTier.badge': 'Dedication Tier',
  'celebration.dedicationTier.subtitle': 'Reached {minPoints} Dedication Pts',
  'celebration.milestone.badge': '{track} Milestone',
  'celebration.milestone.subtitle': '{description} · +{points} Dedication Pts',
  'celebration.dailyQuest.badge': 'Daily Quest',
  'celebration.dailyQuest.subtitle': 'Quest complete · +{points} Dedication Pts',
  'celebration.weeklyQuest.badge': 'Weekly Quest',
  'celebration.weeklyQuest.subtitle':
    'Weekly quest complete · +{points} Dedication Pts',
  'celebration.legacyDailyQuest.badge': "Today's Quest",
  'celebration.legacyDailyQuest.title': 'Daily Quest Complete',
  'celebration.legacyDailyQuest.subtitle':
    'Earned {target}/{target} quest points today',

  // Profile store validation & backup errors
  'profile.error.maxProfiles': 'Maximum of {max} profiles reached.',
  'profile.error.emptyName': 'Profile name cannot be empty.',
  'profile.error.duplicateName': 'A profile named "{name}" already exists.',
  'profile.error.notFound': 'Profile not found.',
  'profile.error.cannotDeleteLast': 'Cannot delete the last remaining profile.',
  'profile.error.backupEmpty': 'Backup JSON is empty.',
  'profile.error.invalidJson': 'Invalid JSON format.',
  'profile.error.backupRootObject': 'Backup root must be a JSON object.',
  'profile.error.backupVersion':
    'Unsupported profile backup version (expected version 1).',
  'profile.error.backupMinProfiles': 'Backup must contain at least one profile.',
  'profile.error.backupInvalidEntry':
    'Backup contains an invalid profile entry.',
  'profile.error.backupInvalidName':
    'Backup contains a profile with an invalid name.',
  'profile.error.backupInvalidLedger':
    'Backup contains a profile with an invalid Elo ledger.',
  'profile.error.backupInvalidRating':
    'Backup contains a profile with an invalid Elo rating.',
  'profile.error.backupNoValidProfiles': 'Backup contains no valid profiles.',

  // Cloud auth & leaderboard errors
  'cloud.error.unavailable':
    'Cloud services are unavailable in this environment.',
  'cloud.error.noSignedInAccount': 'No signed-in Google account found.',
  'cloud.error.popupClosed': 'Sign-in cancelled before completion.',
  'cloud.error.cancelledPopup': 'A sign-in popup is already open.',
  'cloud.error.popupBlocked':
    'Sign-in popup was blocked by your browser. Please allow popups and retry.',
  'cloud.error.unauthorizedDomain':
    'This domain is not authorized for Google Sign-In in Firebase.',
  'cloud.error.networkFailed':
    'Network error while connecting to Google Sign-In.',
  'cloud.error.operationNotAllowed':
    'Google Sign-In is not enabled on this Firebase project.',
  'cloud.error.requiresRecentLogin':
    'Please re-confirm your Google sign-in to delete your account.',
  'cloud.error.userMismatch':
    'Please select the same Google account you are currently signed in with.',
  'cloud.error.genericSignIn': 'Unable to sign in with Google right now.',
  'cloud.error.leaderboardDedicationIndex':
    'Global Dedication leaderboard is initializing. Please try again shortly.',
  'cloud.error.leaderboardEloIndex':
    'Global Top 50 leaderboard is initializing. Please try again shortly.',
  'cloud.error.leaderboardUnavailable':
    'Unable to reach Global Top 50 right now. Please try again.',
  'cloud.error.leaderboardGeneric':
    'Unable to load Global Top 50 right now. Please try again.',
  'cloud.error.leaderboardDedicationGeneric':
    'Unable to load Global Dedication Top 50 right now.',

  // Document titles & bootstrap errors
  'app.title.arena': 'Chess3D · Sanctum Dichotomy',
  'app.title.inspector': 'Chess3D · Rig & Asset Inspector',
  'app.error.closed': 'Application is closed.',
  'error.webglInitTitle': 'WebGL Initialization Failed',
  'error.webglFallbackDetail': 'WebGL context could not be initialized.',
  'error.manifestUnavailableTitle': 'Asset Manifest Unavailable',
  'error.manifestFallbackDetail': 'Unable to load asset manifest.',

  // 2D board accessibility labels
  'board2d.ariaLabel': '2D Chess Board',
  'board2d.empty': 'empty',
  'board2d.selected': 'selected',
  'board2d.capture': 'capture',
  'board2d.legalMove': 'legal move',
  'board2d.inCheck': 'in check',
  'board2d.hint': 'hint',

  // Arena, view mode & profile notices
  'arena.notice.fallback2d':
    'Could not load 3D Sanctum right now. Staying in 2D Classic.',
  'arena.error.load3DPieces': 'Failed to load 3D chess pieces.',
  'profile.error.signOutBeforeDeleteCloud':
    'Sign out of Google before deleting your cloud-linked profile.',

  // Cloud sync status messages
  'cloud.status.openingSignIn': 'Opening Google Sign-In...',
  'cloud.status.signInFailed': 'Google Sign-In failed.',
  'cloud.status.deletingAccount':
    'Deleting cloud profile and leaderboard entry...',
  'cloud.status.deletedAll':
    'Account, cloud data, and local profile permanently deleted.',
  'cloud.status.deletedCloudOnly':
    'Cloud account and leaderboard entry deleted. Local browser save kept.',
  'cloud.status.deleteFailed':
    'Unable to delete account right now. Please try again.',
  'cloud.status.syncingProfile': 'Syncing cloud profile...',
  'cloud.status.syncFailed': 'Cloud sync failed.',
  'cloud.status.localProfilePaused':
    'Local profile active (Google Cloud sync paused)',

  // Opening trainer dynamic feedback
  'trainer.feedback.opponentOpening': 'Opponent opening...',
  'trainer.feedback.playFromMemory': 'Play the next book move from memory.',
  'trainer.feedback.hintPiece': 'Hint: move the highlighted piece.',
  'trainer.feedback.hintPlayMove': 'Hint: play {move}.',
  'trainer.feedback.followHighlighted':
    'Follow the highlighted book move: {move}',
  'trainer.feedback.notBookMove':
    'Not the book move. Try again or press Hint.',

  // Puzzle trainer & Puzzle Rush dynamic feedback
  'puzzle.feedback.settingUp': 'Setting up tactical position...',
  'puzzle.feedback.sideToMove': '{side} to move. Find the best tactic!',
  'puzzle.feedback.hintSquare':
    'Hint: look closely at the piece on {square}.',
  'puzzle.feedback.revealMove': 'Reveal: play {move} ({from} to {to}).',
  'puzzle.feedback.notQuite': 'Not quite. Try another move or use Hint.',
  'puzzle.feedback.rushMissed': 'Missed! Best was {move}.',
  'puzzle.feedback.replyNoteContinuation':
    '{move}: {note} Find the continuation!',
  'puzzle.feedback.findContinuation': 'Find the winning continuation!',
  'puzzle.feedback.rushCorrect': 'Correct! +1 (Score: {score})',
  'puzzle.feedback.rushCorrectWithElo':
    'Correct! +1 (Score: {score}) · Chess Elo +{eloDelta}',
  'puzzle.feedback.rushPerfect':
    'PERFECT RUSH! {score}/{total} puzzles solved!',
  'puzzle.feedback.rushComplete':
    'Rush Complete! {score}/{total} puzzles solved.',

  // Locale switcher & units
  'locale.switchAria': 'Language switcher',
  'unit.elo': 'Elo',
  'unit.pts': 'Pts',
  'unit.secondsShort': '{sec}s',
  'unit.fps': '{fps} FPS',
  'unit.fpsUnknown': '-- FPS',

  // Common filters, panel toggles & accessibility
  'filter.all': 'All',
  'panel.collapse': 'Collapse panel',
  'panel.expand': 'Expand panel',
  'stars.aria': '{stars} of 3 stars',
  'rush.livesAria': '{lives} of {maxLives} lives remaining',

  // Draw reasons
  'chess.drawReason.stalemate': 'stalemate',
  'chess.drawReason.threefold': 'threefold repetition',
  'chess.drawReason.insufficient': 'insufficient material',
  'chess.drawReason.fiftyMove': 'fifty-move rule',
  'chess.drawReason.draw': 'draw',

  // Faction labels
  'faction.humanShort': 'Human',
  'faction.symbioteShort': 'Symbiote',
  'faction.humanWhite': 'Human (White)',
  'faction.symbioteBlack': 'Symbiote (Black)',
  'faction.whiteTitle': 'Human · White',
  'faction.whiteDesc': 'Warm Amber · Marble & Gold',
  'faction.blackTitle': 'Symbiote · Black',
  'faction.blackDesc': 'Electric Cyan · Obsidian & Glow',

  // Camera presets
  'camera.white': 'White',
  'camera.black': 'Black',
  'camera.cinematic': 'Cinematic',
  'camera.top': 'Top',

  // Badge tiers
  'badgeTier.bronze': 'Bronze',
  'badgeTier.silver': 'Silver',
  'badgeTier.gold': 'Gold',

  // Assist summary pieces
  'assist.aiHintOne': '{count} AI hint',
  'assist.aiHintMany': '{count} AI hints',
  'assist.undoOne': '{count} undo',
  'assist.undoMany': '{count} undos',

  // 2D Classic Board stage
  'board2d.classicAria': '2D Classic Chess Board',
  'board2d.bookLabel': 'Book ({eco})',
  'board2d.moveShort': 'Move {done}/{total}',
  'board2d.rushShort': 'Rush {score}',
  'board2d.status.resigned': 'Resigned · {winner} Wins!',
  'board2d.status.checkmate': 'Checkmate! {winner} Wins.',
  'board2d.status.stalemate': 'Stalemate · Draw.',
  'board2d.status.draw': 'Draw',
  'board2d.status.drawWithReason': 'Draw ({reason})',
  'board2d.status.aiThinking': 'AI is thinking...',
  'board2d.status.inCheck': 'Check! Protect your King.',
  'board2d.status.yourTurn': 'Your turn ({side})',
  'board2d.status.sideToMove': '{side} to move',

  // Arena HUD & Topbar
  'hud.backToLobby': 'Back to Lobby',
  'hud.switchTo2d': 'Switch to 2D Classic',
  'hud.switchTo3d': 'Switch to 3D Sanctum',
  'hud.switchViewTitle': 'Switch Board View Mode',
  'hud.menuOpen': '☰ Menu',
  'hud.menuClose': '✕ Close',
  'hud.menuOpenAria': 'Open menu',
  'hud.menuCloseAria': 'Close menu',
  'hud.lobby': 'Lobby',
  'hud.openings': 'Openings',
  'hud.puzzles': 'Puzzles',
  'hud.rigInspector': 'Rig Inspector',
  'hud.playArena': 'Play Arena',
  'hud.playAsWhite': 'Play as White',
  'hud.playAsBlack': 'Play as Black',
  'hud.aiDifficulty': 'AI Difficulty',
  'hud.aiMove': 'AI Move',
  'hud.aiMoveTitleRated':
    'Ask AI to play a move for you (-20% max Elo gain this match)',
  'hud.aiMoveTitlePractice': 'Play an AI-assisted move (Practice · Unrated)',
  'hud.hint': 'Hint',
  'hud.undo': 'Undo',
  'hud.undoTitleRated': 'Undo last move (-10% max Elo gain this match)',
  'hud.undoTitlePractice': 'Undo last move (Practice · Unrated)',
  'hud.resign': 'Resign',
  'hud.confirmResign': 'Confirm Resign?',
  'hud.resignTitle': 'Click twice to resign the current match',
  'hud.newGame': 'New Game',
  'hud.sound': 'Sound',
  'hud.soundOn': 'Sound On',
  'hud.muted': 'Muted',
  'hud.muteAria': 'Mute audio (M)',
  'hud.unmuteAria': 'Unmute audio (M)',
  'hud.muteAllAria': 'Mute all audio (M)',
  'hud.unmuteAllAria': 'Unmute all audio (M)',
  'hud.toggleAudioTitle': 'Toggle Audio (M)',
  'hud.toggleAllAudioTitle': 'Mute or Unmute All Audio (M)',
  'hud.musicOn': 'Music On',
  'hud.musicOff': 'Music Off',
  'hud.turnMusicOffAria': 'Turn music off',
  'hud.turnMusicOnAria': 'Turn music on',
  'hud.toggleMusicTitle': 'Toggle Soundtrack Music',
  'hud.nextTrack': 'Next music track',
  'hud.nextTrackNow': 'Next track (now: {track})',
  'hud.capturedAria': 'Captured Pieces and Recent Moves',
  'hud.recentMoves': 'Recent Moves',
  'hud.checkBadge': 'CHECK!',
  'hud.playAgain': 'Play Again',
  'hud.status.resigned': 'RESIGNED · {winner} Wins!',
  'hud.status.checkmate': 'CHECKMATE · {winner} Wins!',
  'hud.status.stalemate': 'STALEMATE · Draw',
  'hud.status.draw': 'DRAW',
  'hud.status.drawWithReason': 'DRAW ({reason})',
  'hud.status.thinking': '{side} Thinking...',
  'hud.status.moving': '{side} Moving...',
  'hud.status.toMove': '{side} to Move',
  'hud.mobileRush': 'Rush · {score}',
  'hud.mobileCheckElo': 'CHECK · {elo}',
  'hud.winPreview': 'Win: +{gain} Elo ({details})',
  'hud.sideSwitchedZero': '0% · side switched',
  'hud.ratedTier': 'rated {tier}',
  'hud.practiceBadge': 'PRACTICE · Unrated',
  'hud.qualityHigh': 'Quality: High',
  'hud.qualityBalanced': 'Quality: Balanced',
  'hud.nowPlayingTitle': 'Now playing: {track}',

  // Pawn Promotion modal
  'promotion.aria': 'Choose Pawn Promotion Piece',
  'promotion.title': 'Promote Pawn',

  // Endgame ("Sanctum Judgment") overlay
  'endgame.eyebrow': 'SANCTUM JUDGMENT',
  'endgame.title.resignation': 'RESIGNATION',
  'endgame.title.checkmate': 'CHECKMATE',
  'endgame.title.stalemate': 'STALEMATE',
  'endgame.title.draw': 'DRAW',
  'endgame.sub.humanResigned': 'Human Resigned · Symbiote Prevails',
  'endgame.sub.symbioteResigned': 'Symbiote Resigned · Human Prevails',
  'endgame.sub.humanPrevails': 'The Old · Human Prevails',
  'endgame.sub.symbiotePrevails': 'The Modern · Symbiote Prevails',
  'endgame.sub.balanceDraw': 'Balance Restored · Draw',
  'endgame.practiceBadge': 'PRACTICE · Unrated (Elo unchanged)',
  'endgame.newPeak': 'NEW PEAK',
  'endgame.row.opponent': 'Opponent',
  'endgame.row.baseElo': 'Base Elo',
  'endgame.row.speedBonus': 'Speed Bonus',
  'endgame.row.assistPenalty': 'AI Assist Penalty',
  'endgame.speedValue':
    '+{bonus} Elo (+{movePct}% moves · +{timePct}% time)',
  'endgame.penaltyValue': '-{penalty} Elo (Max {capPct}%{details})',
  'endgame.sideSwitched': 'side switched',
  'endgame.stat.moves': 'Moves',
  'endgame.stat.time': 'Time',
  'endgame.stat.captures': 'Captures',
  'endgame.stat.aiTier': 'AI Tier',
  'endgame.btn.newMatch': 'New Match',
  'endgame.btn.switchRematch': 'Switch Sides & Rematch',
  'endgame.btn.inspect': 'Inspect Board',

  // Lobby header, Cloud bar & View mode
  'lobby.eyebrow': 'SPLIT CATHEDRAL ARENA',
  'lobby.audioControlsAria': 'Lobby audio controls',
  'lobby.tagline': 'Human Artisanal · White  vs  Human×AI Symbiote · Black',
  'lobby.cloud.signIn': 'Sign in with Google',
  'lobby.cloud.signingIn': 'Signing in...',
  'lobby.cloud.guestPill': 'Guest · Local Save',
  'lobby.cloud.connecting': 'Connecting...',
  'lobby.cloud.defaultPlayer': 'Sanctum Player',
  'lobby.cloud.synced': 'Cloud Synced',
  'lobby.cloud.syncedTitle': 'Progress and leaderboard synced to cloud',
  'lobby.cloud.syncing': 'Syncing...',
  'lobby.cloud.syncingTitle': 'Syncing profile to Sanctum Cloud',
  'lobby.cloud.paused': 'Cloud Paused',
  'lobby.cloud.syncIssue': 'Sync Issue',
  'lobby.cloud.syncIssueTitle': 'Unable to sync right now',
  'lobby.cloud.syncIssueLocal': 'Unable to sync right now. Saved locally.',
  'lobby.cloud.deleting': 'Deleting...',
  'lobby.cloud.deletingTitle': 'Deleting account and cloud data',
  'lobby.cloud.signOut': 'Sign Out',
  'lobby.cloud.deleteAccount': 'Delete Account',
  'lobby.cloud.deleteConfirmText':
    'Permanently delete your Google Cloud save, Global Top 50 entry, and Firebase Auth account? This cannot be undone.',
  'lobby.cloud.deleteAlsoLocal':
    'Also erase linked local profile from this browser',
  'lobby.cloud.deleteConfirmBtn': 'Confirm Permanent Delete',
  'lobby.viewModeAria': 'Board View Mode',
  'lobby.view3d.title': '3D Sanctum',
  'lobby.view3d.sub': 'Cathedral & VFX',
  'lobby.view2d.title': '2D Classic',
  'lobby.view2d.sub': 'Crisp · Mobile Ready',
  'lobby.loadingPieces': 'Loading 3D Pieces {loaded} / {total}...',
  'lobby.loadingFailed': 'Asset Loading Failed',
  'lobby.switchTo2d': 'Switch to 2D Classic',

  // Goals, Quests & Badges panel
  'goals.panelAria':
    'Performance Rank, Dedication, Quests, and Achievement Badges',
  'goals.rankBadge': 'RANK',
  'goals.dedicationBadge': 'DEDICATION',
  'goals.dailyQuestPill': 'DAILY QUEST',
  'goals.weeklyQuestPill': 'WEEKLY QUEST',
  'goals.questDoneShort': 'Done ✓',
  'goals.questCompletedCta': 'Completed ✓',
  'goals.topRankReached': 'Top Rank Reached!',
  'goals.topDedicationReached': 'Top Tier Reached!',
  'goals.rankNextProgress': '{current} / {next} Elo · Next: {label}',
  'goals.dedicationNextProgress': '{current} / {next} Pts · Next: {label}',
  'goals.dedicationTopProgress': '{prefix} · {count} Badges',
  'goals.allBadgesLabel': 'Achievement Badges',
  'goals.trackAllUnlockedTitle': 'All {track} Badges Unlocked!',
  'goals.trackAllUnlockedDesc': 'Every {trackLower} badge unlocked.',
  'goals.practiceCta': 'Practice',
  'goals.goCta': 'Go',

  // Lobby Profiles & Backup
  'lobby.profiles.label': 'Player Profile',
  'lobby.profiles.addBtn': '+ New Player',
  'lobby.profiles.renameBtn': 'Rename',
  'lobby.profiles.deleteBtn': 'Delete',
  'lobby.profiles.confirmDelete': 'Confirm Delete?',
  'lobby.profiles.deleteTitle': 'Click twice to delete the active profile',
  'lobby.profiles.newPlaceholder': 'Enter player name...',
  'lobby.profiles.newAria': 'New player name',
  'lobby.profiles.addSubmit': 'Add',
  'lobby.profiles.renamePlaceholder': 'Rename active player...',
  'lobby.profiles.renameAria': 'Rename active player',
  'lobby.profiles.savedMatchTitle': 'Paused match saved',
  'lobby.profiles.deleted': 'Profile deleted.',
  'lobby.profiles.created': 'Player profile created!',
  'lobby.profiles.renamed': 'Player name updated!',
  'lobby.backup.export': 'Export JSON',
  'lobby.backup.exportTitle':
    'Download all player profiles and saved matches as JSON',
  'lobby.backup.import': 'Import JSON',
  'lobby.backup.importTitle':
    'Restore player profiles from a JSON backup file',
  'lobby.backup.exported': 'Backup exported!',
  'lobby.backup.exportFailed': 'Could not export backup.',
  'lobby.backup.tooLarge': 'Backup file exceeds 2 MB limit.',
  'lobby.backup.imported': 'Imported {count} profile(s)!',
  'lobby.backup.readFailed': 'Failed to read backup file.',

  // Lobby Elo Strip
  'lobby.elo.current': 'Current Elo',
  'lobby.elo.peak': 'Peak Elo',
  'lobby.elo.record': 'W / D / L',
  'lobby.elo.streak': 'Streak',
  'lobby.elo.bestStreakTitle': 'Best win streak: {best}',

  // Dual Leaderboard
  'leaderboard.tabsAria': 'Leaderboard views',
  'leaderboard.tabGlobal': 'Global Top 50',
  'leaderboard.tabLocal': 'Local Profiles',
  'leaderboard.metricAria': 'Ranking metric',
  'leaderboard.metricElo': 'Performance (Elo)',
  'leaderboard.metricDedication': 'Dedication (Pts)',
  'leaderboard.refresh': '↻ Refresh',
  'leaderboard.syncing': '↻ Syncing...',
  'leaderboard.refreshTitle': 'Refresh Global Top 50 Leaderboard',
  'leaderboard.col.rank': '#',
  'leaderboard.col.player': 'Player',
  'leaderboard.col.eloPeak': 'Elo (Peak)',
  'leaderboard.col.elo': 'Elo',
  'leaderboard.col.peak': 'Peak',
  'leaderboard.col.wdl': 'W/D/L',
  'leaderboard.col.rush': 'Rush',
  'leaderboard.col.stars': 'Stars',
  'leaderboard.col.dedication': 'Dedication',
  'leaderboard.col.badges': 'Badges',
  'leaderboard.col.quests': 'Quests',
  'leaderboard.col.streak': 'Streak',
  'leaderboard.youBadge': 'YOU',
  'leaderboard.starsTitle': 'Openings: {openings} ★ · Puzzles: {puzzles} ★',
  'leaderboard.globalEloLoading': 'Loading Global Top 50...',
  'leaderboard.globalEloEmpty':
    'No ranked Sanctum players yet. Sign in with Google to claim #1.',
  'leaderboard.globalDedicationLoading': 'Loading Global Dedication Top 50...',
  'leaderboard.globalDedicationEmpty':
    'No Dedication rankings yet. Complete a quest or sign in with Google to claim #1.',

  // Lobby Match Setup & CTAs
  'lobby.faction.label': 'Choose Faction',
  'lobby.diff.label': 'AI Difficulty',
  'lobby.quality.label': 'Visual Quality',
  'lobby.quality.high': 'High',
  'lobby.quality.balanced': 'Balanced',
  'lobby.cta.enterArena': 'Enter Arena',
  'lobby.cta.resumeMatch': 'Resume Saved Match (Move {moves} · {time})',
  'lobby.cta.newMatch': 'New Match',
  'lobby.cta.openings': 'Opening Trainer ({stars}/{max} ★)',
  'lobby.cta.puzzles': 'Tactics Puzzles ({summary})',
  'lobby.creditsPrefix':
    'Created by Zoltán CSABA · Code: PolyForm Noncommercial 1.0.0 · 3D & Audio: CC BY-NC 4.0 · ',

  // Opening Trainer HUD
  'trainer.pickerAria': 'Opening Repertoire Picker',
  'trainer.pickerTitle': 'OPENING TRAINER',
  'trainer.filterAria': 'Filter openings by side',
  'trainer.masterySummary':
    '{stars} / {max} ★ · {mastered} / {total} Mastered',
  'trainer.expandMobile': 'Openings ▾',
  'trainer.expandDesktop': 'Openings ({stars}/{max} ★) ▸',
  'trainer.coachAria': 'Opening Coach',
  'trainer.coachEyebrow': 'COACH',
  'trainer.coachExpandMobile': 'Coach ▴',
  'trainer.coachExpandMobileDone': 'Complete! ▴',
  'trainer.coachExpandDesktop': '◂ Coach',
  'trainer.coachExpandDesktopDone': '◂ Complete!',
  'trainer.mode.guided': 'Guided',
  'trainer.mode.drill': 'Drill',
  'trainer.progress': 'Move {done} / {total}',
  'trainer.drillTimer': 'Think: {think}s / {par}s par',
  'trainer.drillStats': 'Hints: {hints} · Mistakes: {mistakes}',
  'trainer.btn.hint': 'Hint',
  'trainer.btn.revealMove': 'Reveal Move',
  'trainer.btn.revealed': 'Revealed',
  'trainer.btn.restartLine': 'Restart Line',
  'trainer.complete.mastered': 'Opening Mastered!',
  'trainer.complete.drillDone': 'Drill Complete',
  'trainer.complete.guidedDone': 'Guided Line Complete',
  'trainer.complete.guidedSummary':
    'Nice work! Switch to Drill mode to play from memory and earn ★★★.',
  'trainer.complete.drillMeta':
    'Think: {think}s / {par}s par · Hints: {hints} · Mistakes: {mistakes}',
  'trainer.btn.playMiddlegame': 'Play Middlegame vs AI',
  'trainer.btn.tryDrill': 'Try Drill',
  'trainer.btn.retryDrill': 'Retry Drill',
  'trainer.btn.nextOpening': 'Next Opening',

  // Tactics Puzzles & Puzzle Rush HUD
  'puzzle.pickerAria': 'Tactics Puzzle Library and Rush Status',
  'puzzle.pickerTitle': 'TACTICS PUZZLES',
  'puzzle.ratingBadge': 'Rating: {rating}',
  'puzzle.bestRushBadge': 'Best Rush: {best}',
  'puzzle.masterySummary': '{stars} / {max} ★ · {solved} / {total} Solved',
  'puzzle.tierFilterAria': 'Filter puzzles by tier',
  'puzzle.themeFilterAria': 'Filter puzzles by theme',
  'puzzle.filter.allThemes': 'All Themes',
  'puzzle.listEmpty': 'No puzzles match these filters.',
  'puzzle.rush.eyebrow': 'PUZZLE RUSH',
  'puzzle.rush.scoreLabel': 'Rush Score',
  'puzzle.rush.streakLabel': 'Streak',
  'puzzle.rush.ratingLabel': 'Puzzle Rating',
  'puzzle.rush.bestLabel': 'Best Rush',
  'puzzle.rush.exitToLibrary': 'Exit Rush to Library',
  'puzzle.expandLibraryMobile': 'Puzzles ▾',
  'puzzle.expandLibraryDesktop': 'Puzzles ({solved}/{total}) ▸',
  'puzzle.expandRushMobile': 'Rush {hearts} · {score} ▾',
  'puzzle.expandRushDesktop': 'Rush {hearts} · {score} ▸',
  'puzzle.coachAria': 'Tactics Puzzle Coach',
  'puzzle.modeAria': 'Puzzle mode',
  'puzzle.mode.library': 'Library',
  'puzzle.mode.rush': 'Puzzle Rush',
  'puzzle.sideToMove': '{side} to Move',
  'puzzle.retryBadge': 'RETRY FOR ★★★',
  'puzzle.progress': 'Move {done} of {total}',
  'puzzle.timerPar': '{clock} / {par} par',
  'puzzle.rushStats': 'Score: {score} · Lives: {lives}/{max}',
  'puzzle.btn.restart': 'Restart',
  'puzzle.btn.restartRush': 'Restart Rush',
  'puzzle.coachExpandMobile': 'Puzzle ▴',
  'puzzle.coachExpandMobileRush': 'Puzzle {hearts} · {score} ▴',
  'puzzle.coachExpandMobileSolved': 'Solved! ▴',
  'puzzle.coachExpandMobileRushOver': 'Rush Over ▴',
  'puzzle.coachExpandDesktopSolved': '◂ Solved!',
  'puzzle.coachExpandDesktopRushOver': '◂ Rush Over',
  'puzzle.solved.mastered': 'Puzzle Mastered!',
  'puzzle.solved.heading': 'Puzzle Solved!',
  'puzzle.solved.ratingDelta': '{delta} Rating',
  'puzzle.solved.mainEloDelta': '+{delta} Chess Elo',
  'puzzle.solved.meta':
    'Time: {think}s / {par}s par · Hints: {hints} · Mistakes: {mistakes}',
  'puzzle.btn.next': 'Next Puzzle',
  'puzzle.btn.replay': 'Replay',
  'puzzle.btn.practiceAi': 'Practice vs AI',
  'puzzle.rushOver.heading': 'PUZZLE RUSH OVER',
  'puzzle.rushOver.perfect': 'PERFECT RUSH!',
  'puzzle.rushOver.solvedCount': '{score} Solved',
  'puzzle.rushOver.newBest': 'NEW BEST!',
  'puzzle.rushOver.ratingLine': 'Puzzle Rating: {rating} ({delta} this run)',
  'puzzle.rushOver.mainEloLine': 'Chess Elo +{delta} (now {elo})',
  'puzzle.btn.rushAgain': 'Play Rush Again',
  'puzzle.btn.backToLibrary': 'Back to Library',

  // Lazy 3D Loading, Error Banners & Celebration Toast
  'view3d.loading': 'Loading 3D Sanctum ({loaded} / {total})...',
  'view3d.stayIn2d': 'Stay in 2D',
  'view3d.retry3d': 'Retry 3D',
  'view3d.dismiss': 'Dismiss',
  'toast.defaultBadge': 'Milestone',
  'toast.dismissAria': 'Dismiss notification',
} as const;

export type MessageKey = keyof typeof EN_MESSAGES;

export const HU_MESSAGES: Record<MessageKey, string> = {
  // Brand
  'brand.title': 'Chess3D: Sanctum Dichotomy',
  'brand.subtitle': 'Varázslósakk Aréna',

  // Language switcher
  'lang.label': 'Nyelv',
  'lang.en': 'EN',
  'lang.hu': 'HU',
  'lang.enFull': 'English',
  'lang.huFull': 'Magyar',
  'lang.switchAria': 'Nyelv váltása erre: {language}',

  // Common UI controls
  'common.close': 'Bezárás',
  'common.cancel': 'Mégse',
  'common.confirm': 'Megerősítés',
  'common.save': 'Mentés',
  'common.delete': 'Törlés',
  'common.reset': 'Alaphelyzet',
  'common.retry': 'Újra',
  'common.back': 'Vissza',
  'common.next': 'Következő',
  'common.start': 'Indítás',
  'common.continue': 'Folytatás',
  'common.loading': 'Betöltés...',
  'common.yes': 'Igen',
  'common.no': 'Nem',

  // Sides and pieces
  'color.white': 'Világos',
  'color.black': 'Sötét',
  'piece.king': 'Király',
  'piece.queen': 'Vezér',
  'piece.rook': 'Bástya',
  'piece.bishop': 'Futó',
  'piece.knight': 'Huszár',
  'piece.pawn': 'Gyalog',

  // Core chess states
  'chess.check': 'Sakk',
  'chess.checkmate': 'Matt',
  'chess.stalemate': 'Patt',
  'chess.draw': 'Döntetlen',

  // AI difficulty labels
  'difficulty.beginner': 'Kezdő',
  'difficulty.novice': 'Újonc',
  'difficulty.apprentice': 'Tanítvány',
  'difficulty.casual': 'Hobbijátékos',
  'difficulty.tactical': 'Taktikus',
  'difficulty.master': 'Mester',
  'difficulty.grandmaster': 'Nagymester',

  // Puzzle tier labels
  'puzzleTier.beginner': 'Kezdő',
  'puzzleTier.tactical': 'Taktikai',
  'puzzleTier.club': 'Klub',
  'puzzleTier.master': 'Mester',

  // Puzzle theme labels
  'puzzleTheme.mate_in_1': '1 lépéses matt',
  'puzzleTheme.mate_in_2': '2 lépéses matt',
  'puzzleTheme.mate_in_3': '3 lépéses matt',
  'puzzleTheme.fork': 'Villa',
  'puzzleTheme.pin_skewer': 'Kötés és nyárs',
  'puzzleTheme.sacrifice': 'Áldozat',
  'puzzleTheme.discovered_attack': 'Felfedett támadás',
  'puzzleTheme.deflection': 'Elterelés',
  'puzzleTheme.promotion': 'Átváltozás',

  // Opening drill evaluation summaries
  'opening.eval.threeStars':
    'Elsajátítva! Hibátlan felidézés a szintidőn belül.',
  'opening.eval.twoStarsOvertime':
    'Hibátlan felidézés! Teljesítsd {parSeconds} mp szintidőn belül a ★★★-ért.',
  'opening.eval.twoStarsStrong':
    'Erős felidézés! Teljesítsd 0 tippel és 0 hibával {parSeconds} mp alatt a ★★★-ért.',
  'opening.eval.oneStar':
    'Változat teljesítve! Csökkentsd a tippek és hibák számát több csillagért.',
  'opening.eval.zeroStars':
    'Gyakorlás befejezve. Próbáld újra legfeljebb 2 tippel és hibával a csillagokért.',

  // Puzzle solve evaluation summaries
  'puzzle.eval.threeStars':
    'Elsajátítva! Hibátlan megoldás a szintidőn belül.',
  'puzzle.eval.twoStarsOvertime':
    'Tiszta megoldás! Teljesítsd {parSeconds} mp szintidőn belül a ★★★-ért.',
  'puzzle.eval.twoStarsSolid':
    'Szép taktika! Oldd meg 0 tippel és 0 hibával {parSeconds} mp alatt a ★★★-ért.',
  'puzzle.eval.oneStar':
    'Feladvány megoldva! Csökkentsd a tippek és hibák számát több csillagért.',

  // Rank ladder labels
  'rank.pawn': 'Gyalog',
  'rank.squire': 'Apród',
  'rank.knight': 'Huszár',
  'rank.bishop': 'Futó',
  'rank.rook': 'Bástya',
  'rank.queen': 'Vezér',
  'rank.sanctum_master': 'Sanctum Mester',
  'rank.grandmaster': 'Nagymester',

  // Dedication ladder labels
  'dedication.initiate': 'Beavatott',
  'dedication.seeker': 'Kereső',
  'dedication.steadfast': 'Állhatatos',
  'dedication.devoted': 'Elkötelezett',
  'dedication.vanguard': 'Élvonalbeli',
  'dedication.eternal': 'Örökös',

  // Goal track labels
  'goalTrack.arena': 'Aréna',
  'goalTrack.tactics': 'Taktika',
  'goalTrack.openings': 'Megnyitások',
  'goalTrack.dedication': 'Elszántság',

  // Goal celebration messages
  'celebration.rankUp.badge': 'Ranglépés',
  'celebration.rankUp.subtitle': '{minElo} sakk Élő elérve',
  'celebration.dedicationTier.badge': 'Elszántság szint',
  'celebration.dedicationTier.subtitle': '{minPoints} elszántság pont elérve',
  'celebration.milestone.badge': '{track} mérföldkő',
  'celebration.milestone.subtitle': '{description} · +{points} elszántság pont',
  'celebration.dailyQuest.badge': 'Napi küldetés',
  'celebration.dailyQuest.subtitle':
    'Küldetés teljesítve · +{points} elszántság pont',
  'celebration.weeklyQuest.badge': 'Heti küldetés',
  'celebration.weeklyQuest.subtitle':
    'Heti küldetés teljesítve · +{points} elszántság pont',
  'celebration.legacyDailyQuest.badge': 'Mai küldetés',
  'celebration.legacyDailyQuest.title': 'Napi küldetés teljesítve',
  'celebration.legacyDailyQuest.subtitle':
    'Megszereztél {target}/{target} küldetéspontot ma',

  // Profile store validation & backup errors
  'profile.error.maxProfiles': 'Elérted a legfeljebb {max} profilos korlátot.',
  'profile.error.emptyName': 'A profilnév nem lehet üres.',
  'profile.error.duplicateName': 'Már létezik „{name}” nevű profil.',
  'profile.error.notFound': 'A profil nem található.',
  'profile.error.cannotDeleteLast': 'Az utolsó megmaradt profil nem törölhető.',
  'profile.error.backupEmpty': 'A biztonsági mentés JSON üres.',
  'profile.error.invalidJson': 'Érvénytelen JSON formátum.',
  'profile.error.backupRootObject':
    'A biztonsági mentés gyökere JSON objektum kell legyen.',
  'profile.error.backupVersion':
    'Nem támogatott profil mentési verzió (1-es verzió szükséges).',
  'profile.error.backupMinProfiles':
    'A biztonsági mentésnek legalább egy profilt kell tartalmaznia.',
  'profile.error.backupInvalidEntry':
    'A biztonsági mentés érvénytelen profilbejegyzést tartalmaz.',
  'profile.error.backupInvalidName':
    'A biztonsági mentés érvénytelen nevű profilt tartalmaz.',
  'profile.error.backupInvalidLedger':
    'A biztonsági mentés érvénytelen Élő-naplójú profilt tartalmaz.',
  'profile.error.backupInvalidRating':
    'A biztonsági mentés érvénytelen Élő-pontszámú profilt tartalmaz.',
  'profile.error.backupNoValidProfiles':
    'A biztonsági mentés nem tartalmaz érvényes profilt.',

  // Cloud auth & leaderboard errors
  'cloud.error.unavailable':
    'A felhőszolgáltatások nem érhetők el ebben a környezetben.',
  'cloud.error.noSignedInAccount': 'Nem található bejelentkezett Google-fiók.',
  'cloud.error.popupClosed':
    'A bejelentkezést megszakítottad a befejezés előtt.',
  'cloud.error.cancelledPopup': 'Már nyitva van egy bejelentkezési ablak.',
  'cloud.error.popupBlocked':
    'A böngésződ letiltotta a bejelentkezési felugró ablakot. Engedélyezd a felugró ablakokat, majd próbáld újra.',
  'cloud.error.unauthorizedDomain':
    'Ez a domain nincs engedélyezve a Google-bejelentkezéshez a Firebase-ben.',
  'cloud.error.networkFailed':
    'Hálózati hiba a Google-bejelentkezéshez való csatlakozás közben.',
  'cloud.error.operationNotAllowed':
    'A Google-bejelentkezés nincs engedélyezve ebben a Firebase projektben.',
  'cloud.error.requiresRecentLogin':
    'A fiókod törléséhez erősítsd meg újra a Google-bejelentkezést.',
  'cloud.error.userMismatch':
    'Kérlek, ugyanazt a Google-fiókot válaszd ki, amellyel jelenleg be vagy jelentkezve.',
  'cloud.error.genericSignIn':
    'Jelenleg nem sikerült bejelentkezni Google-fiókkal.',
  'cloud.error.leaderboardDedicationIndex':
    'A globális Elszántság ranglista éppen inicializálódik. Kérlek, próbáld újra hamarosan.',
  'cloud.error.leaderboardEloIndex':
    'A globális Top 50 ranglista éppen inicializálódik. Kérlek, próbáld újra hamarosan.',
  'cloud.error.leaderboardUnavailable':
    'A globális Top 50 jelenleg nem érhető el. Kérlek, próbáld újra.',
  'cloud.error.leaderboardGeneric':
    'Jelenleg nem sikerült betölteni a globális Top 50 ranglistát. Kérlek, próbáld újra.',
  'cloud.error.leaderboardDedicationGeneric':
    'Jelenleg nem sikerült betölteni a globális Elszántság Top 50 ranglistát.',

  // Document titles & bootstrap errors
  'app.title.arena': 'Chess3D · Sanctum Dichotomy',
  'app.title.inspector': 'Chess3D · Rig & Asset Inspector',
  'app.error.closed': 'Az alkalmazás be van zárva.',
  'error.webglInitTitle': 'A WebGL inicializálása sikertelen',
  'error.webglFallbackDetail': 'Nem sikerült létrehozni a WebGL kontextust.',
  'error.manifestUnavailableTitle': 'Az eszközjegyzék nem érhető el',
  'error.manifestFallbackDetail': 'Nem sikerült betölteni az eszközjegyzéket.',

  // 2D board accessibility labels
  'board2d.ariaLabel': '2D sakktábla',
  'board2d.empty': 'üres',
  'board2d.selected': 'kijelölve',
  'board2d.capture': 'ütés',
  'board2d.legalMove': 'szabályos lépés',
  'board2d.inCheck': 'sakkban',
  'board2d.hint': 'tipp',

  // Arena, view mode & profile notices
  'arena.notice.fallback2d':
    'A 3D Sanctum most nem tölthető be. Maradunk a 2D Klasszikus módban.',
  'arena.error.load3DPieces': 'Nem sikerült betölteni a 3D sakkbábukat.',
  'profile.error.signOutBeforeDeleteCloud':
    'A felhőhöz kötött profil törlése előtt jelentkezz ki a Google-fiókodból.',

  // Cloud sync status messages
  'cloud.status.openingSignIn': 'Google-bejelentkezés megnyitása...',
  'cloud.status.signInFailed': 'A Google-bejelentkezés sikertelen.',
  'cloud.status.deletingAccount':
    'Felhőprofil és ranglistabejegyzés törlése...',
  'cloud.status.deletedAll':
    'A fiók, a felhőadatok és a helyi profil véglegesen törölve.',
  'cloud.status.deletedCloudOnly':
    'A felhőfiók és a ranglistabejegyzés törölve. A helyi böngészőmentés megmaradt.',
  'cloud.status.deleteFailed':
    'Jelenleg nem sikerült törölni a fiókot. Kérlek, próbáld újra.',
  'cloud.status.syncingProfile': 'Felhőprofil szinkronizálása...',
  'cloud.status.syncFailed': 'A felhőszinkronizálás sikertelen.',
  'cloud.status.localProfilePaused':
    'Helyi profil aktív (a Google-felhő szinkronizálás szünetel)',

  // Opening trainer dynamic feedback
  'trainer.feedback.opponentOpening': 'Az ellenfél megnyitása...',
  'trainer.feedback.playFromMemory':
    'Lépj a következő elméleti lépéssel emlékezetből.',
  'trainer.feedback.hintPiece': 'Tipp: lépj a kiemelt bábuval.',
  'trainer.feedback.hintPlayMove': 'Tipp: lépj így: {move}.',
  'trainer.feedback.followHighlighted':
    'Kövesd a kiemelt elméleti lépést: {move}',
  'trainer.feedback.notBookMove':
    'Ez nem az elméleti lépés. Próbáld újra, vagy kérj tippet.',

  // Puzzle trainer & Puzzle Rush dynamic feedback
  'puzzle.feedback.settingUp': 'Taktikai állás felállítása...',
  'puzzle.feedback.sideToMove': '{side} lép. Találd meg a legjobb taktikát!',
  'puzzle.feedback.hintSquare':
    'Tipp: nézd meg alaposan a bábut ezen a mezőn: {square}.',
  'puzzle.feedback.revealMove':
    'Megoldás: {move} ({from} mezőről {to} mezőre).',
  'puzzle.feedback.notQuite':
    'Nem egészen. Próbálj másik lépést, vagy kérj tippet.',
  'puzzle.feedback.rushMissed': 'Elhibáztad! A legjobb lépés ez volt: {move}.',
  'puzzle.feedback.replyNoteContinuation':
    '{move}: {note} Találd meg a folytatást!',
  'puzzle.feedback.findContinuation': 'Találd meg a nyerő folytatást!',
  'puzzle.feedback.rushCorrect': 'Helyes! +1 (Pontszám: {score})',
  'puzzle.feedback.rushCorrectWithElo':
    'Helyes! +1 (Pontszám: {score}) · Sakk Élő +{eloDelta}',
  'puzzle.feedback.rushPerfect':
    'TÖKÉLETES ROHAM! {score}/{total} feladvány megoldva!',
  'puzzle.feedback.rushComplete':
    'Roham befejezve! {score}/{total} feladvány megoldva.',

  // Locale switcher & units
  'locale.switchAria': 'Nyelvválasztó',
  'unit.elo': 'Élő',
  'unit.pts': 'pont',
  'unit.secondsShort': '{sec} mp',
  'unit.fps': '{fps} FPS',
  'unit.fpsUnknown': '-- FPS',

  // Common filters, panel toggles & accessibility
  'filter.all': 'Mind',
  'panel.collapse': 'Panel összecsukása',
  'panel.expand': 'Panel kibontása',
  'stars.aria': '3-ból {stars} csillag',
  'rush.livesAria': '{lives} / {maxLives} élet maradt',

  // Draw reasons
  'chess.drawReason.stalemate': 'patt',
  'chess.drawReason.threefold': 'háromszori állásismétlés',
  'chess.drawReason.insufficient': 'elégtelen anyag',
  'chess.drawReason.fiftyMove': '50 lépéses szabály',
  'chess.drawReason.draw': 'döntetlen',

  // Faction labels
  'faction.humanShort': 'Ember',
  'faction.symbioteShort': 'Szimbióta',
  'faction.humanWhite': 'Ember (Világos)',
  'faction.symbioteBlack': 'Szimbióta (Sötét)',
  'faction.whiteTitle': 'Ember · Világos',
  'faction.whiteDesc': 'Meleg borostyán · Márvány és arany',
  'faction.blackTitle': 'Szimbióta · Sötét',
  'faction.blackDesc': 'Elektromos cián · Obszidián és fény',

  // Camera presets
  'camera.white': 'Világos',
  'camera.black': 'Sötét',
  'camera.cinematic': 'Filmszerű',
  'camera.top': 'Felülnézet',

  // Badge tiers
  'badgeTier.bronze': 'Bronz',
  'badgeTier.silver': 'Ezüst',
  'badgeTier.gold': 'Arany',

  // Assist summary pieces
  'assist.aiHintOne': '{count} MI tipp',
  'assist.aiHintMany': '{count} MI tipp',
  'assist.undoOne': '{count} visszavonás',
  'assist.undoMany': '{count} visszavonás',

  // 2D Classic Board stage
  'board2d.classicAria': '2D Klasszikus sakktábla',
  'board2d.bookLabel': 'Elmélet ({eco})',
  'board2d.moveShort': 'Lépés {done}/{total}',
  'board2d.rushShort': 'Roham {score}',
  'board2d.status.resigned': 'Feladás · {winner} nyert!',
  'board2d.status.checkmate': 'Matt! {winner} nyert.',
  'board2d.status.stalemate': 'Patt · Döntetlen.',
  'board2d.status.draw': 'Döntetlen',
  'board2d.status.drawWithReason': 'Döntetlen ({reason})',
  'board2d.status.aiThinking': 'Az MI gondolkodik...',
  'board2d.status.inCheck': 'Sakk! Védd meg a királyod!',
  'board2d.status.yourTurn': 'Te lépsz ({side})',
  'board2d.status.sideToMove': '{side} lép',

  // Arena HUD & Topbar
  'hud.backToLobby': 'Vissza a lobbiba',
  'hud.switchTo2d': 'Váltás 2D Klasszikus módra',
  'hud.switchTo3d': 'Váltás 3D Sanctum módra',
  'hud.switchViewTitle': 'Táblanézet váltása',
  'hud.menuOpen': '☰ Menü',
  'hud.menuClose': '✕ Bezár',
  'hud.menuOpenAria': 'Menü megnyitása',
  'hud.menuCloseAria': 'Menü bezárása',
  'hud.lobby': 'Lobbi',
  'hud.openings': 'Megnyitások',
  'hud.puzzles': 'Feladványok',
  'hud.rigInspector': '3D Vizsgáló',
  'hud.playArena': 'Aréna játék',
  'hud.playAsWhite': 'Világossal',
  'hud.playAsBlack': 'Sötéttel',
  'hud.aiDifficulty': 'MI nehézség',
  'hud.aiMove': 'MI lépés',
  'hud.aiMoveTitleRated':
    'Kérj lépést az MI-től (-20% max Élő nyereség ebben a partiban)',
  'hud.aiMoveTitlePractice': 'MI-támogatott lépés (Gyakorlás · Nem rangsorolt)',
  'hud.hint': 'Tipp',
  'hud.undo': 'Vissza',
  'hud.undoTitleRated':
    'Utolsó lépés visszavonása (-10% max Élő nyereség ebben a partiban)',
  'hud.undoTitlePractice':
    'Utolsó lépés visszavonása (Gyakorlás · Nem rangsorolt)',
  'hud.resign': 'Feladás',
  'hud.confirmResign': 'Biztos feladod?',
  'hud.resignTitle': 'Kattints kétszer az aktuális parti feladásához',
  'hud.newGame': 'Új játék',
  'hud.sound': 'Hang',
  'hud.soundOn': 'Hang be',
  'hud.muted': 'Némítva',
  'hud.muteAria': 'Hang némítása (M)',
  'hud.unmuteAria': 'Hang visszakapcsolása (M)',
  'hud.muteAllAria': 'Összes hang némítása (M)',
  'hud.unmuteAllAria': 'Összes hang visszakapcsolása (M)',
  'hud.toggleAudioTitle': 'Hang be/ki (M)',
  'hud.toggleAllAudioTitle': 'Összes hang némítása vagy visszakapcsolása (M)',
  'hud.musicOn': 'Zene be',
  'hud.musicOff': 'Zene ki',
  'hud.turnMusicOffAria': 'Zene kikapcsolása',
  'hud.turnMusicOnAria': 'Zene bekapcsolása',
  'hud.toggleMusicTitle': 'Háttérzene be/ki',
  'hud.nextTrack': 'Következő zeneszám',
  'hud.nextTrackNow': 'Következő zeneszám (most: {track})',
  'hud.capturedAria': 'Leütött bábuk és legutóbbi lépések',
  'hud.recentMoves': 'Legutóbbi lépések',
  'hud.checkBadge': 'SAKK!',
  'hud.playAgain': 'Újra',
  'hud.status.resigned': 'FELADÁS · {winner} nyert!',
  'hud.status.checkmate': 'MATT · {winner} nyert!',
  'hud.status.stalemate': 'PATT · Döntetlen',
  'hud.status.draw': 'DÖNTETLEN',
  'hud.status.drawWithReason': 'DÖNTETLEN ({reason})',
  'hud.status.thinking': '{side} gondolkodik...',
  'hud.status.moving': '{side} lép...',
  'hud.status.toMove': '{side} következik',
  'hud.mobileRush': 'Roham · {score}',
  'hud.mobileCheckElo': 'SAKK · {elo}',
  'hud.winPreview': 'Győzelem: +{gain} Élő ({details})',
  'hud.sideSwitchedZero': '0% · oldalváltás',
  'hud.ratedTier': 'rangsorolva: {tier}',
  'hud.practiceBadge': 'GYAKORLÁS · Nem rangsorolt',
  'hud.qualityHigh': 'Minőség: Magas',
  'hud.qualityBalanced': 'Minőség: Kiegyensúlyozott',
  'hud.nowPlayingTitle': 'Most szól: {track}',

  // Pawn Promotion modal
  'promotion.aria': 'Válassz átváltozási bábut',
  'promotion.title': 'Gyalog átváltoztatása',

  // Endgame ("Sanctum Judgment") overlay
  'endgame.eyebrow': 'A SANCTUM ÍTÉLETE',
  'endgame.title.resignation': 'FELADÁS',
  'endgame.title.checkmate': 'SAKK-MATT',
  'endgame.title.stalemate': 'PATT',
  'endgame.title.draw': 'DÖNTETLEN',
  'endgame.sub.humanResigned': 'Ember feladta · A Szimbióta győzött',
  'endgame.sub.symbioteResigned': 'Szimbióta feladta · Az Ember győzött',
  'endgame.sub.humanPrevails': 'A Régi · Az Ember győzött',
  'endgame.sub.symbiotePrevails': 'A Modern · A Szimbióta győzött',
  'endgame.sub.balanceDraw': 'Egyensúly helyreállt · Döntetlen',
  'endgame.practiceBadge': 'GYAKORLÁS · Nem rangsorolt (Élő változatlan)',
  'endgame.newPeak': 'ÚJ CSÚCS',
  'endgame.row.opponent': 'Ellenfél',
  'endgame.row.baseElo': 'Alap Élő',
  'endgame.row.speedBonus': 'Gyorsasági bónusz',
  'endgame.row.assistPenalty': 'MI segítség levonás',
  'endgame.speedValue':
    '+{bonus} Élő (+{movePct}% lépés · +{timePct}% idő)',
  'endgame.penaltyValue': '-{penalty} Élő (Max {capPct}%{details})',
  'endgame.sideSwitched': 'oldalváltás',
  'endgame.stat.moves': 'Lépések',
  'endgame.stat.time': 'Idő',
  'endgame.stat.captures': 'Ütések',
  'endgame.stat.aiTier': 'MI szint',
  'endgame.btn.newMatch': 'Új parti',
  'endgame.btn.switchRematch': 'Oldalcsere és visszavágó',
  'endgame.btn.inspect': 'Tábla megtekintése',

  // Lobby header, Cloud bar & View mode
  'lobby.eyebrow': 'KETTÉOSZTOTT KATEDRÁLIS ARÉNA',
  'lobby.audioControlsAria': 'Lobbi hangvezérlők',
  'lobby.tagline': 'Emberi kézműves · Világos  vs  Ember×MI Szimbióta · Sötét',
  'lobby.cloud.signIn': 'Bejelentkezés Google-lal',
  'lobby.cloud.signingIn': 'Bejelentkezés...',
  'lobby.cloud.guestPill': 'Vendég · Helyi mentés',
  'lobby.cloud.connecting': 'Csatlakozás...',
  'lobby.cloud.defaultPlayer': 'Sanctum játékos',
  'lobby.cloud.synced': 'Felhő szinkronizálva',
  'lobby.cloud.syncedTitle': 'A haladás és a ranglista szinkronizálva a felhővel',
  'lobby.cloud.syncing': 'Szinkronizálás...',
  'lobby.cloud.syncingTitle': 'Profil szinkronizálása a Sanctum felhőbe',
  'lobby.cloud.paused': 'Felhő szünetel',
  'lobby.cloud.syncIssue': 'Szinkron hiba',
  'lobby.cloud.syncIssueTitle': 'Jelenleg nem sikerült szinkronizálni',
  'lobby.cloud.syncIssueLocal':
    'Jelenleg nem sikerült szinkronizálni. Helyben elmentve.',
  'lobby.cloud.deleting': 'Törlés...',
  'lobby.cloud.deletingTitle': 'Fiók és felhőadatok törlése',
  'lobby.cloud.signOut': 'Kijelentkezés',
  'lobby.cloud.deleteAccount': 'Fiók törlése',
  'lobby.cloud.deleteConfirmText':
    'Véglegesen törlöd a Google-felhő mentésed, a Globális Top 50 bejegyzésed és a Firebase Auth fiókod? Ez nem vonható vissza.',
  'lobby.cloud.deleteAlsoLocal':
    'A böngészőben tárolt helyi profil törlése is',
  'lobby.cloud.deleteConfirmBtn': 'Végleges törlés megerősítése',
  'lobby.viewModeAria': 'Táblanézet mód',
  'lobby.view3d.title': '3D Sanctum',
  'lobby.view3d.sub': 'Katedrális és VFX',
  'lobby.view2d.title': '2D Klasszikus',
  'lobby.view2d.sub': 'Éles · Mobilbarát',
  'lobby.loadingPieces': '3D bábuk betöltése {loaded} / {total}...',
  'lobby.loadingFailed': 'Az eszközök betöltése sikertelen',
  'lobby.switchTo2d': 'Váltás 2D Klasszikus módra',

  // Goals, Quests & Badges panel
  'goals.panelAria':
    'Teljesítményrang, Elszántság, Küldetések és Teljesítményjelvények',
  'goals.rankBadge': 'RANG',
  'goals.dedicationBadge': 'ELSZÁNTSÁG',
  'goals.dailyQuestPill': 'NAPI KÜLDETÉS',
  'goals.weeklyQuestPill': 'HETI KÜLDETÉS',
  'goals.questDoneShort': 'Kész ✓',
  'goals.questCompletedCta': 'Teljesítve ✓',
  'goals.topRankReached': 'Elérted a legmagasabb rangot!',
  'goals.topDedicationReached': 'Elérted a legmagasabb szintet!',
  'goals.rankNextProgress': '{current} / {next} Élő · Következő: {label}',
  'goals.dedicationNextProgress': '{current} / {next} pont · Következő: {label}',
  'goals.dedicationTopProgress': '{prefix} · {count} jelvény',
  'goals.allBadgesLabel': 'Teljesítményjelvények',
  'goals.trackAllUnlockedTitle': 'Minden jelvény feloldva: {track}',
  'goals.trackAllUnlockedDesc':
    'Ebben a kategóriában ({trackLower}) az összes jelvényt megszerezted.',
  'goals.practiceCta': 'Gyakorlás',
  'goals.goCta': 'Indítás',

  // Lobby Profiles & Backup
  'lobby.profiles.label': 'Játékosprofil',
  'lobby.profiles.addBtn': '+ Új játékos',
  'lobby.profiles.renameBtn': 'Átnevezés',
  'lobby.profiles.deleteBtn': 'Törlés',
  'lobby.profiles.confirmDelete': 'Biztos törlöd?',
  'lobby.profiles.deleteTitle': 'Kattints kétszer az aktív profil törléséhez',
  'lobby.profiles.newPlaceholder': 'Add meg a játékos nevét...',
  'lobby.profiles.newAria': 'Új játékos neve',
  'lobby.profiles.addSubmit': 'Hozzáadás',
  'lobby.profiles.renamePlaceholder': 'Aktív játékos átnevezése...',
  'lobby.profiles.renameAria': 'Aktív játékos átnevezése',
  'lobby.profiles.savedMatchTitle': 'Félbehagyott parti mentve',
  'lobby.profiles.deleted': 'Profil törölve.',
  'lobby.profiles.created': 'Játékosprofil létrehozva!',
  'lobby.profiles.renamed': 'Játékosnév frissítve!',
  'lobby.backup.export': 'JSON export',
  'lobby.backup.exportTitle':
    'Összes játékosprofil és mentett parti letöltése JSON-ként',
  'lobby.backup.import': 'JSON import',
  'lobby.backup.importTitle':
    'Játékosprofilok visszaállítása JSON mentésfájlból',
  'lobby.backup.exported': 'Mentés exportálva!',
  'lobby.backup.exportFailed': 'Nem sikerült exportálni a mentést.',
  'lobby.backup.tooLarge': 'A mentésfájl meghaladja a 2 MB-os korlátot.',
  'lobby.backup.imported': '{count} profil importálva!',
  'lobby.backup.readFailed': 'Nem sikerült beolvasni a mentésfájlt.',

  // Lobby Elo Strip
  'lobby.elo.current': 'Jelenlegi Élő',
  'lobby.elo.peak': 'Csúcs Élő',
  'lobby.elo.record': 'Gy / D / V',
  'lobby.elo.streak': 'Sorozat',
  'lobby.elo.bestStreakTitle': 'Legjobb győzelmi sorozat: {best}',

  // Dual Leaderboard
  'leaderboard.tabsAria': 'Ranglista nézetek',
  'leaderboard.tabGlobal': 'Globális Top 50',
  'leaderboard.tabLocal': 'Helyi profilok',
  'leaderboard.metricAria': 'Ranglista mutató',
  'leaderboard.metricElo': 'Teljesítmény (Élő)',
  'leaderboard.metricDedication': 'Elszántság (pont)',
  'leaderboard.refresh': '↻ Frissítés',
  'leaderboard.syncing': '↻ Frissítés...',
  'leaderboard.refreshTitle': 'Globális Top 50 ranglista frissítése',
  'leaderboard.col.rank': '#',
  'leaderboard.col.player': 'Játékos',
  'leaderboard.col.eloPeak': 'Élő (Csúcs)',
  'leaderboard.col.elo': 'Élő',
  'leaderboard.col.peak': 'Csúcs',
  'leaderboard.col.wdl': 'Gy/D/V',
  'leaderboard.col.rush': 'Roham',
  'leaderboard.col.stars': 'Csillag',
  'leaderboard.col.dedication': 'Elszántság',
  'leaderboard.col.badges': 'Jelvény',
  'leaderboard.col.quests': 'Küldetés',
  'leaderboard.col.streak': 'Sorozat',
  'leaderboard.youBadge': 'TE',
  'leaderboard.starsTitle': 'Megnyitások: {openings} ★ · Feladványok: {puzzles} ★',
  'leaderboard.globalEloLoading': 'Globális Top 50 betöltése...',
  'leaderboard.globalEloEmpty':
    'Még nincs rangsorolt Sanctum játékos. Jelentkezz be Google-lal az 1. helyért.',
  'leaderboard.globalDedicationLoading':
    'Globális Elszántság Top 50 betöltése...',
  'leaderboard.globalDedicationEmpty':
    'Még nincs Elszántság rangsor. Teljesíts egy küldetést vagy jelentkezz be Google-lal az 1. helyért.',

  // Lobby Match Setup & CTAs
  'lobby.faction.label': 'Válassz oldalt',
  'lobby.diff.label': 'MI nehézség',
  'lobby.quality.label': 'Grafikai minőség',
  'lobby.quality.high': 'Magas',
  'lobby.quality.balanced': 'Kiegyensúlyozott',
  'lobby.cta.enterArena': 'Belépés az arénába',
  'lobby.cta.resumeMatch': 'Mentett parti folytatása ({moves}. lépés · {time})',
  'lobby.cta.newMatch': 'Új parti',
  'lobby.cta.openings': 'Megnyitás tréner ({stars}/{max} ★)',
  'lobby.cta.puzzles': 'Taktikai feladványok ({summary})',
  'lobby.creditsPrefix':
    'Készítette: CSABA Zoltán · Kód: PolyForm Noncommercial 1.0.0 · 3D és Hang: CC BY-NC 4.0 · ',

  // Opening Trainer HUD
  'trainer.pickerAria': 'Megnyitás repertoár választó',
  'trainer.pickerTitle': 'MEGNYITÁS TRÉNER',
  'trainer.filterAria': 'Megnyitások szűrése oldal szerint',
  'trainer.masterySummary':
    '{stars} / {max} ★ · {mastered} / {total} elsajátítva',
  'trainer.expandMobile': 'Megnyitások ▾',
  'trainer.expandDesktop': 'Megnyitások ({stars}/{max} ★) ▸',
  'trainer.coachAria': 'Megnyitás edző',
  'trainer.coachEyebrow': 'EDZŐ',
  'trainer.coachExpandMobile': 'Edző ▴',
  'trainer.coachExpandMobileDone': 'Kész! ▴',
  'trainer.coachExpandDesktop': '◂ Edző',
  'trainer.coachExpandDesktopDone': '◂ Kész!',
  'trainer.mode.guided': 'Útmutató',
  'trainer.mode.drill': 'Gyakorlás',
  'trainer.progress': 'Lépés: {done} / {total}',
  'trainer.drillTimer': 'Idő: {think} mp / {par} mp szintidő',
  'trainer.drillStats': 'Tippek: {hints} · Hibák: {mistakes}',
  'trainer.btn.hint': 'Tipp',
  'trainer.btn.revealMove': 'Lépés felfedése',
  'trainer.btn.revealed': 'Felfedve',
  'trainer.btn.restartLine': 'Változat újrakezdése',
  'trainer.complete.mastered': 'Megnyitás elsajátítva!',
  'trainer.complete.drillDone': 'Gyakorlás teljesítve',
  'trainer.complete.guidedDone': 'Útmutató teljesítve',
  'trainer.complete.guidedSummary':
    'Szép munka! Válts Gyakorlás módra, hogy emlékezetből játszd le és ★★★-ot szerezz.',
  'trainer.complete.drillMeta':
    'Idő: {think} mp / {par} mp szintidő · Tippek: {hints} · Hibák: {mistakes}',
  'trainer.btn.playMiddlegame': 'Középjáték az MI ellen',
  'trainer.btn.tryDrill': 'Gyakorlás próba',
  'trainer.btn.retryDrill': 'Gyakorlás újra',
  'trainer.btn.nextOpening': 'Következő megnyitás',

  // Tactics Puzzles & Puzzle Rush HUD
  'puzzle.pickerAria': 'Taktikai feladványkönyvtár és Feladványroham állapot',
  'puzzle.pickerTitle': 'TAKTIKAI FELADVÁNYOK',
  'puzzle.ratingBadge': 'Értékszám: {rating}',
  'puzzle.bestRushBadge': 'Legjobb Roham: {best}',
  'puzzle.masterySummary': '{stars} / {max} ★ · {solved} / {total} megoldva',
  'puzzle.tierFilterAria': 'Feladványok szűrése szint szerint',
  'puzzle.themeFilterAria': 'Feladványok szűrése téma szerint',
  'puzzle.filter.allThemes': 'Minden téma',
  'puzzle.listEmpty': 'Nincs a szűrőknek megfelelő feladvány.',
  'puzzle.rush.eyebrow': 'FELADVÁNYROHAM',
  'puzzle.rush.scoreLabel': 'Roham pontszám',
  'puzzle.rush.streakLabel': 'Sorozat',
  'puzzle.rush.ratingLabel': 'Feladvány pontszám',
  'puzzle.rush.bestLabel': 'Legjobb Roham',
  'puzzle.rush.exitToLibrary': 'Kilépés a könyvtárba',
  'puzzle.expandLibraryMobile': 'Feladványok ▾',
  'puzzle.expandLibraryDesktop': 'Feladványok ({solved}/{total}) ▸',
  'puzzle.expandRushMobile': 'Roham {hearts} · {score} ▾',
  'puzzle.expandRushDesktop': 'Roham {hearts} · {score} ▸',
  'puzzle.coachAria': 'Taktikai feladvány edző',
  'puzzle.modeAria': 'Feladvány mód',
  'puzzle.mode.library': 'Könyvtár',
  'puzzle.mode.rush': 'Roham',
  'puzzle.sideToMove': '{side} lép',
  'puzzle.retryBadge': 'ÚJRA A ★★★-ÉRT',
  'puzzle.progress': 'Lépés: {done} / {total}',
  'puzzle.timerPar': '{clock} / {par} szintidő',
  'puzzle.rushStats': 'Pontszám: {score} · Életek: {lives}/{max}',
  'puzzle.btn.restart': 'Újrakezdés',
  'puzzle.btn.restartRush': 'Roham újrakezdése',
  'puzzle.coachExpandMobile': 'Feladvány ▴',
  'puzzle.coachExpandMobileRush': 'Feladvány {hearts} · {score} ▴',
  'puzzle.coachExpandMobileSolved': 'Megoldva! ▴',
  'puzzle.coachExpandMobileRushOver': 'Roham vége ▴',
  'puzzle.coachExpandDesktopSolved': '◂ Megoldva!',
  'puzzle.coachExpandDesktopRushOver': '◂ Roham vége',
  'puzzle.solved.mastered': 'Feladvány elsajátítva!',
  'puzzle.solved.heading': 'Feladvány megoldva!',
  'puzzle.solved.ratingDelta': '{delta} pontszám',
  'puzzle.solved.mainEloDelta': '+{delta} sakk Élő',
  'puzzle.solved.meta':
    'Idő: {think} mp / {par} mp szintidő · Tippek: {hints} · Hibák: {mistakes}',
  'puzzle.btn.next': 'Következő feladvány',
  'puzzle.btn.replay': 'Újrajátszás',
  'puzzle.btn.practiceAi': 'Gyakorlás MI ellen',
  'puzzle.rushOver.heading': 'FELADVÁNYROHAM VÉGE',
  'puzzle.rushOver.perfect': 'TÖKÉLETES ROHAM!',
  'puzzle.rushOver.solvedCount': '{score} megoldva',
  'puzzle.rushOver.newBest': 'ÚJ REKORD!',
  'puzzle.rushOver.ratingLine':
    'Feladvány pontszám: {rating} ({delta} ebben a körben)',
  'puzzle.rushOver.mainEloLine': 'Sakk Élő +{delta} (most: {elo})',
  'puzzle.btn.rushAgain': 'Új Feladványroham',
  'puzzle.btn.backToLibrary': 'Vissza a könyvtárba',

  // Lazy 3D Loading, Error Banners & Celebration Toast
  'view3d.loading': '3D Sanctum betöltése ({loaded} / {total})...',
  'view3d.stayIn2d': 'Maradás 2D-ben',
  'view3d.retry3d': '3D újra',
  'view3d.dismiss': 'Bezárás',
  'toast.defaultBadge': 'Mérföldkő',
  'toast.dismissAria': 'Értesítés bezárása',
};

const PARAM_TOKEN_RE = /\{([a-zA-Z0-9_]+)\}/g;

export function t(
  key: MessageKey,
  params?: Record<string, string | number>,
  locale: Locale = getLocale(),
): string {
  const dict = locale === 'hu' ? HU_MESSAGES : EN_MESSAGES;
  const template = dict[key] ?? EN_MESSAGES[key];
  if (!params) {
    return template;
  }
  return template.replace(PARAM_TOKEN_RE, (match, token: string) => {
    if (Object.prototype.hasOwnProperty.call(params, token)) {
      return String(params[token]);
    }
    return match;
  });
}
