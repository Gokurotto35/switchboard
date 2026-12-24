// Checks the modules for the client's own corner at work in the real hub, with a made-up client:
// your status, your profile and the friends list.
// node test/sim/run-client-modules.mjs [part of a check's name: only these]
import assert from 'node:assert/strict';
import { runChecks } from './browser.mjs';
import { clickEntry, flip, inHub, labels, menuEntries, notes, openPageOf } from './hub-page.mjs';

const PHASE = '/lol-gameflow/v1/gameflow-phase';
const ME = '/lol-chat/v1/me';
const CHAT = '/lol-chat/v1/session';
const LOADED = { sessionState: 'loaded' };

// ---------- Custom Online Status ----------
const CHAT_IS_ON = { [CHAT]: LOADED, [ME]: { availability: 'chat', statusMessage: 'my own' } };
const status = (availability) => [`PUT ${ME}`, { availability }];
const message = (statusMessage) => [`PUT ${ME}`, { statusMessage }];
/** Your corner as the client builds it: a click on the status icon switches between Online and Away by itself. */
const showIdentity = (hub) => hub.eval(() => {
  const corner = Object.assign(document.createElement('div'), { className: 'lol-social-identity' });
  corner.innerHTML = '<style>.availability-hitbox { position: fixed; left: 1100px; top: 60px; width: 16px; height: 16px; background: green; }</style><div class="availability-hitbox"><i class="availability-icon"></i></div>';
  window.byClient = 0;
  corner.querySelector('.availability-hitbox').addEventListener('click', () => { window.byClient += 1; });
  document.body.append(corner);
});
const byClient = (hub) => hub.eval(() => window.byClient);
const writeMessage = async (hub, text) => {
  await hub.eval(() => document.querySelector('.ah-m-page:not([hidden]) .ah-m-text').select());
  if (text) await hub.type(text); else await hub.key('Backspace');
  await hub.eval(() => document.activeElement.blur()); await hub.wait(150);
};
/** A client that does as it is told: what is sent about you is its answer from then on, and news a moment later. */
const obeys = (hub) => { hub.after[`PUT ${ME}`] = (body) => { hub.answers[ME] = { ...hub.answers[ME], ...body }; setTimeout(() => hub.emit(ME, hub.answers[ME]), 30); }; };
const statusOn = (saved, checks, answers = CHAT_IS_ON) => inHub({ customOnlineStatus: { enabled: true, ...saved } }, answers, async (hub) => { await showIdentity(hub); await hub.wait(150); await checks(hub); });
const onlineStatus = [
  ['Custom Online Status: its page shows the saved values and saves under the same names; while it is off nothing goes out', inHub({ customOnlineStatus: { enabled: false, status: 'mobile', statusMsg: 'brb' } }, CHAT_IS_ON, async (hub) => {
    await openPageOf(hub, 'Custom Online Status');
    assert.deepEqual(await labels(hub), [['Enable Custom Online Status', 'false'], ['Status', 'Mobile']]);
    assert.equal(await hub.eval(() => document.querySelector('.ah-m-text').value), 'brb');
    await hub.eval(() => document.querySelector('.ah-select').focus()); await hub.key('ArrowDown');
    await writeMessage(hub, 'back at 8');
    assert.deepEqual((await hub.saved()).customOnlineStatus, { enabled: false, status: 'offline', statusMsg: 'back at 8' });
    assert.deepEqual(hub.sent, []);
  })],
  ['Custom Online Status: the saved status and message go out once chat is there, and not a moment earlier', statusOn({ status: 'offline', statusMsg: 'brb' }, async (hub) => {
    await hub.emit(ME, { availability: 'chat', statusMessage: 'my own' }); await hub.emit(CHAT, { sessionState: 'initializing' }); await hub.wait(150);
    assert.deepEqual(hub.sent, []);
    hub.answers[ME] = CHAT_IS_ON[ME];
    await hub.emit(CHAT, LOADED); await hub.wait(150);
    assert.deepEqual(hub.sent, [status('offline'), message('brb')]);
    await hub.emit(CHAT, LOADED); await hub.emit(ME, { availability: 'offline', statusMessage: 'brb' }); await hub.wait(150);
    assert.equal(hub.sent.length, 2, 'and only once');
  }, {})],
  ['Custom Online Status: chat is there but has no answer yet: the next news about you is enough, for the message too', statusOn({ status: 'offline', statusMsg: 'brb' }, async (hub) => {
    await hub.emit(CHAT, LOADED); await hub.wait(150);
    assert.deepEqual(hub.sent, []);
    await hub.emit(ME, { availability: 'chat' }); await hub.wait(150);
    assert.deepEqual(hub.sent, [status('offline'), message('brb')]);
  }, {})],
  ['Custom Online Status: an answer that is older than the news does not count: chat is there, and Offline holds', async () => {
    let answerSession;
    await inHub({ customOnlineStatus: { enabled: false, status: 'offline' } }, { ...CHAT_IS_ON, [CHAT]: new Promise((done) => { answerSession = done; }) }, async (hub) => {
      await openPageOf(hub, 'Custom Online Status'); await flip(hub, 'Enable Custom Online Status'); await hub.wait(100);
      await hub.emit(CHAT, LOADED); await hub.wait(150);
      assert.deepEqual(hub.sent.splice(0), [status('offline')]);
      answerSession({ sessionState: 'connected' }); await hub.emit(ME, { availability: 'offline' }); await hub.wait(1000);
      await hub.emit(ME, { availability: 'away' }); await hub.wait(150);
      assert.deepEqual(hub.sent, [status('offline')]);
    })();
  }],
  ['Custom Online Status: an empty message leaves your own one alone, and nothing is sent that is already there', async () => {
    await statusOn({ status: 'offline', statusMsg: '' }, async (hub) => assert.deepEqual(hub.sent, [status('offline')]))();
    await statusOn({ status: 'chat', statusMsg: 'my own' }, async (hub) => assert.deepEqual(hub.sent, []))();
  }],
  ['Custom Online Status: a click on the status icon opens our menu instead of switching; what you choose goes out and is saved', statusOn({ status: 'away' }, async (hub) => {
    hub.sent.length = 0;
    await hub.click('.availability-hitbox');
    assert.deepEqual([await menuEntries(hub), await byClient(hub)], [['Online', '✓ Away', 'Do Not Disturb', 'Mobile', 'Offline'], 0]);
    await clickEntry(hub, 'Offline'); await hub.wait(150);
    assert.deepEqual([hub.sent, (await hub.saved()).customOnlineStatus.status, await menuEntries(hub)], [[status('offline')], 'offline', null]);
    await openPageOf(hub, 'Custom Online Status');
    assert.deepEqual((await labels(hub))[1], ['Status', 'Offline'], 'its page knows');
  })],
  ['Custom Online Status: switched off, the icon works as it does without the hub', async () => {
    await inHub({ customOnlineStatus: { enabled: false } }, CHAT_IS_ON, async (hub) => {
      await showIdentity(hub); await hub.click('.availability-hitbox');
      assert.deepEqual([await menuEntries(hub), await byClient(hub)], [null, 1]);
    })();
  }],
  ['Custom Online Status: the client sets Away after ten minutes: Offline is back; Online is left to the client', async () => {
    for (const [chosen, back] of [['offline', [status('offline')]], ['chat', []]]) {
      await statusOn({ status: chosen }, async (hub) => {
        await hub.emit(ME, { availability: chosen }); await hub.wait(100); hub.sent.length = 0;
        await hub.emit(ME, { availability: 'away' }); await hub.wait(150);
        assert.deepEqual(hub.sent, back, chosen);
      })();
    }
  }],
  ['Custom Online Status: a game begins and ends, whichever the client says first: Away waits for the end, Offline holds all the way', async () => {
    for (const [chosen, during, after] of [['away', [], [status('away')]], ['offline', [status('offline')], []]]) {
      for (const statusFirst of [true, false]) {
        await statusOn({ status: chosen }, async (hub) => {
          const both = async (nextPhase, availability) => {
            const events = [[ME, { availability }], [PHASE, nextPhase]];
            for (const event of statusFirst ? events : events.reverse()) { await hub.emit(...event); await hub.wait(80); }
            return hub.sent.splice(0);
          };
          await hub.emit(ME, { availability: chosen }); await hub.wait(100); hub.sent.length = 0;
          assert.deepEqual(await both('InProgress', 'dnd'), during, `${chosen} during the game`);
          if (during.length) await hub.emit(ME, { availability: chosen }); // the client did as told
          assert.deepEqual(await both('EndOfGame', during.length ? chosen : 'chat'), after, `${chosen} after the game`);
        })();
      }
    }
  }],
  ['Custom Online Status: Offline holds from the queue to the game; each time the client sets In Game costs one request', statusOn({ status: 'offline' }, async (hub) => {
    obeys(hub); hub.sent.length = 0;
    for (const [phase, availability] of [['Matchmaking', 'dnd'], ['ReadyCheck', null], ['ChampSelect', 'dnd'], ['InProgress', 'dnd']]) {
      if (availability) await hub.emit(ME, { availability });
      await hub.emit(PHASE, phase); await hub.wait(1200);
      assert.deepEqual([hub.sent.splice(0), hub.answers[ME].availability], [availability ? [status('offline')] : [], 'offline'], phase);
    }
  }, { ...CHAT_IS_ON, [ME]: { availability: 'offline' } })],
  ['Custom Online Status: on and off again before the client has said anything: friends see you as usual', inHub({ customOnlineStatus: { enabled: false, status: 'offline' } }, CHAT_IS_ON, async (hub) => {
    await openPageOf(hub, 'Custom Online Status');
    await flip(hub, 'Enable Custom Online Status'); await hub.wait(100); await flip(hub, 'Enable Custom Online Status'); await hub.wait(100);
    assert.deepEqual(hub.sent, [status('offline'), status('chat')]);
  })],
  ['Custom Online Status: a message was written and saved, then another status chosen at the icon: the page knows it', statusOn({ status: 'away' }, async (hub) => {
    await openPageOf(hub, 'Custom Online Status'); await writeMessage(hub, 'back at 8'); await hub.key('Escape');
    await hub.click('.availability-hitbox'); await clickEntry(hub, 'Offline'); await hub.wait(150);
    await openPageOf(hub, 'Custom Online Status');
    assert.deepEqual([(await labels(hub))[1], await hub.eval(() => document.querySelector('.ah-m-page:not([hidden]) .ah-m-text').value)], [['Status', 'Offline'], 'back at 8']);
  })],
  ['Custom Online Status: a new message is sent once; an emptied box leaves what you have; a refused one says so', statusOn({ status: 'chat' }, async (hub) => {
    await openPageOf(hub, 'Custom Online Status');
    await writeMessage(hub, 'back at 8');
    assert.deepEqual(hub.sent.splice(0), [message('back at 8')]);
    await writeMessage(hub, '');
    assert.deepEqual([hub.sent, (await hub.saved()).customOnlineStatus.statusMsg, await notes(hub)], [[], '', []]);
    hub.refused.add(`PUT ${ME}`, 451); await writeMessage(hub, 'rude');
    assert.deepEqual(await notes(hub), ['The client does not allow this message.']);
    hub.refused.add(`PUT ${ME}`); await writeMessage(hub, 'again');
    assert.deepEqual((await notes(hub))[1], 'Your message could not be saved.');
  })],
  ['Custom Online Status: its switch works at once: on sends your status, off goes back to Online, in a game to In Game', async () => {
    for (const [phase, usual] of [['None', 'chat'], ['InProgress', 'dnd']]) {
      await inHub({ customOnlineStatus: { enabled: false, status: 'offline' } }, { ...CHAT_IS_ON, [PHASE]: phase }, async (hub) => {
        await openPageOf(hub, 'Custom Online Status');
        await flip(hub, 'Enable Custom Online Status'); await hub.wait(150);
        assert.deepEqual(hub.sent.splice(0), [status('offline')]);
        await hub.emit(ME, { availability: 'offline' });
        await flip(hub, 'Enable Custom Online Status'); await hub.wait(150);
        assert.deepEqual(hub.sent.splice(0), [status(usual)], phase);
        await hub.emit(ME, { availability: 'away' }); await hub.wait(150);
        assert.deepEqual(hub.sent, [], 'and then it leaves you alone');
      })();
    }
  }],
  ['Custom Online Status: the client refuses a status you chose: it says so; one it only puts back stays quiet', statusOn({ status: 'chat' }, async (hub) => {
    hub.refused.add(`PUT ${ME}`);
    await hub.click('.availability-hitbox'); await clickEntry(hub, 'Mobile'); await hub.wait(150);
    assert.deepEqual(await notes(hub), ['Your status could not be changed.']);
    await hub.emit(ME, { availability: 'away' }); await hub.wait(150);
    assert.equal((await notes(hub)).length, 1);
  })],
];

// ---------- Profile Tweaks ----------
const SUMMARY = '/lol-challenges/v1/summary-player-data/local-player';
const PREFERENCES = 'POST /lol-challenges/v1/update-player-preferences';
const REGALIA = '/lol-regalia/v2/current-summoner/regalia';
const BACKGROUND = '/lol-summoner/v1/current-summoner/summoner-profile';
const SKINS = '/lol-champions/v1/inventories/42/skins-minimal';
const TOKENS = '/lol-challenges/v1/challenges/local-player';
const ENGLISH = 'https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1';
const skin = (id, name, owned) => ({ id, name, tilePath: `/lol-game-data/assets/${id}.jpg`, ownership: { owned } });
const token = (id, name, currentLevel) => ({ id, name, currentLevel, levelToIconPath: { [currentLevel]: `/lol-game-data/assets/${id}.png` } });
const LOOKS = {
  [SUMMARY]: { title: { itemId: 10101, name: 'Yorgun' }, bannerId: '23', crestId: '1', prestigeCrestBorderLevel: 500, selectedChallengesString: '510008,401106,101101' },
  [REGALIA]: { bannerType: 'blank', crestType: 'prestige', preferredBannerType: 'lastSeasonHighestRank', preferredCrestType: 'prestige', selectedPrestigeCrest: 21, summonerLevel: 672 },
  [BACKGROUND]: { backgroundSkinId: 33001, backgroundSkinAugments: 'x', regalia: '' },
  [SKINS]: [skin(33000, 'Rammus', true), skin(33001, 'Kral Rammus', true), skin(33002, 'Krom Rammus', false), skin(1000, 'Annie', true)],
  [TOKENS]: { 510008: token(510008, 'Resmi Giyim', 'MASTER'), 401106: token(401106, 'Usta', 'GOLD'), 101101: token(101101, 'Gazi', 'IRON'), 101102: token(101102, 'Yeni', 'NONE') },
};
const IN_ENGLISH = {
  [`${ENGLISH}/skins.json`]: JSON.stringify({ 33000: { id: 33000, name: 'Rammus' }, 33001: { id: 33001, name: 'King Rammus' }, 33002: { id: 33002, name: 'Chrome Rammus' } }),
  [`${ENGLISH}/challenges.json`]: JSON.stringify({ challenges: { 510008: { name: 'Formal Attire' }, 401106: { name: 'Jack of All Champs' }, 101101: { name: 'Mayhem Veteran' } }, titles: { 'a-b': { itemId: 10101, name: 'The Tired' } } }),
};
const NOW = { title: '10101', bannerAccent: '23', crestBorder: '1', prestigeCrestBorderLevel: 500, challengeIds: [510008, 401106, 101101] };
const profileIsThere = (hub) => hub.until(() => document.querySelector('.ah-m-page:not([hidden]) .ah-profile .ah-search'));
const openProfile = async (hub) => { await openPageOf(hub, 'Profile Tweaks'); await profileIsThere(hub); await hub.wait(150); }; // the English names come a moment later
const comeBack = async (hub) => { await hub.click('.ah-m-list .ah-m-tab', 'Arena God Tracker'); await hub.click('.ah-m-list .ah-m-tab', 'Profile Tweaks'); await profileIsThere(hub); await hub.wait(150); };
/** A client that does as it is told: what was saved is on your profile, `later` ms after its answer. */
function takesOver(hub, later = 0) {
  const change = (address, next) => { const apply = () => { hub.answers[address] = { ...hub.answers[address], ...next }; }; if (later) setTimeout(apply, later); else apply(); };
  hub.after[PREFERENCES] = ({ bannerAccent, challengeIds }) => change(SUMMARY, { ...(bannerAccent ? { bannerId: bannerAccent } : {}), selectedChallengesString: challengeIds.join() });
  hub.after[`PUT ${REGALIA}`] = (body) => change(REGALIA, body);
  hub.after[`POST ${BACKGROUND}`] = ({ key, value }) => change(BACKGROUND, { [key]: value });
}
/** What the page says your profile has, and what the boxes hold. */
const profileNow = (hub) => hub.eval(() => [
  [...document.querySelectorAll('.ah-profile-now dd')].map((e) => e.textContent),
  [...document.querySelectorAll('.ah-profile-now .ah-profile-token')].map((e) => e.title),
  [...document.querySelectorAll('.ah-profile .ah-search')].map((e) => e.value),
]);
const press = async (hub, text) => { await hub.click('.ah-profile .ah-m-btn', text); await hub.wait(200); await hub.until(() => !document.querySelector('.ah-profile').inert); };
const saveIsOff = (hub) => hub.eval(() => [...document.querySelectorAll('.ah-m-page:not([hidden]) .ah-m-btn')].find((b) => b.textContent === 'Save tokens').disabled);
const typeInto = async (hub, label, text) => { await hub.eval((name) => document.querySelector(`.ah-search[aria-label="${name}"]`).select(), label); await hub.type(text); await hub.wait(80); };
const offered = (hub) => hub.eval(() => [...document.querySelectorAll('.ah-match')].map((e) => [...e.querySelectorAll('span')].map((part) => part.textContent).filter(Boolean).join(', ')));
const profileOn = (checks, saved = {}, answers = {}) => inHub({ profileTweaks: { profileTokenIds: ['1', '2', '3'], ...saved } }, { ...LOOKS, ...IN_ENGLISH, ...answers }, async (hub) => { takesOver(hub); await openProfile(hub); await checks(hub); });
const profileLook = [
  ['Profile Tweaks: opening the page shows what the profile has, sends and saves nothing', profileOn(async (hub) => {
    assert.deepEqual(await profileNow(hub), [['The Tired', 'from your collection', 'by level'], ['Formal Attire', 'Jack of All Champs', 'Mayhem Veteran'], ['King Rammus', 'Formal Attire', 'Jack of All Champs', 'Mayhem Veteran']]);
    assert.deepEqual(await labels(hub).then((rows) => rows[0]), ['Background: also offer skins you do not own', 'false']);
    await comeBack(hub);
    assert.deepEqual([hub.sent, (await hub.saved()).profileTweaks], [[], { profileTokenIds: ['1', '2', '3'] }]);
    assert.equal(hub.asked.filter((url) => url.endsWith('skins.json')).length, 1, 'the big list is read once');
  })],
  ['Profile Tweaks: nothing is read before the page is opened', inHub({}, { ...LOOKS, ...IN_ENGLISH }, async (hub) => {
    await hub.wait(200);
    assert.deepEqual(hub.asked.filter((url) => /skins|challenges/.test(url)), []);
  })],
  ['Profile Tweaks: Plain banner and No border: one request each, everything else as the profile has it', profileOn(async (hub) => {
    await press(hub, 'Plain banner');
    assert.deepEqual(hub.sent.splice(0), [[PREFERENCES, { ...NOW, bannerAccent: '1' }]]);
    assert.equal((await profileNow(hub))[0][1], 'plain');
    await press(hub, 'No border');
    assert.deepEqual(hub.sent.splice(0), [[`PUT ${REGALIA}`, { preferredCrestType: 'prestige', preferredBannerType: 'lastSeasonHighestRank', selectedPrestigeCrest: 22 }]]);
    assert.equal((await profileNow(hub))[0][2], 'none');
  })],
  ['Profile Tweaks: a border you took away stays away when something else is saved', profileOn(async (hub) => {
    assert.equal((await profileNow(hub))[0][2], 'none');
    await press(hub, 'Plain banner');
    assert.deepEqual(hub.writes, [PREFERENCES, `PUT ${REGALIA}`]);
    assert.equal(hub.sent[1][1].selectedPrestigeCrest, 22);
  }, {}, { [REGALIA]: { ...LOOKS[REGALIA], selectedPrestigeCrest: 22 } })],
  ['Profile Tweaks: tokens are found by name; the same one may be there twice; they are saved under the old name', profileOn(async (hub) => {
    assert.equal(await saveIsOff(hub), true, 'nothing to save yet');
    await typeInto(hub, 'Token 2', 'formal');
    assert.deepEqual(await offered(hub), ['Formal Attire, Master']);
    await hub.key('Enter');
    await typeInto(hub, 'Token 3', 'yeni');
    assert.deepEqual(await offered(hub), [], 'not earned');
    await hub.key('Escape');
    await hub.eval(() => document.querySelectorAll('.ah-profile .ah-clear')[2].click());
    assert.deepEqual([hub.sent, (await profileNow(hub))[2]], [[], ['King Rammus', 'Formal Attire', 'Formal Attire', '']]);
    await comeBack(hub);
    assert.deepEqual((await profileNow(hub))[2], ['King Rammus', 'Formal Attire', 'Formal Attire', ''], 'still there when you come back');
    await press(hub, 'Save tokens');
    assert.deepEqual(hub.sent, [[PREFERENCES, { ...NOW, challengeIds: [510008, 510008, -1] }]]);
    assert.deepEqual((await hub.saved()).profileTweaks, { profileTokenIds: ['510008', '510008', ''] });
    assert.deepEqual([await saveIsOff(hub), (await profileNow(hub))[1]], [true, ['Formal Attire', 'Formal Attire']], 'saved, and that is what the page shows');
  })],
  ['Profile Tweaks: the first token in all three places', profileOn(async (hub) => {
    await hub.click('.ah-profile .ah-m-btn', 'Token 1 in all three places');
    assert.deepEqual((await profileNow(hub))[2].slice(1), ['Formal Attire', 'Formal Attire', 'Formal Attire']);
    await press(hub, 'Save tokens');
    assert.deepEqual(hub.sent[0][1].challengeIds, [510008, 510008, 510008]);
  })],
  ['Profile Tweaks: title, banner and tokens changed in the client while the page is open stay when you save one token', profileOn(async (hub) => {
    await typeInto(hub, 'Token 1', 'usta'); await hub.key('Enter');
    hub.answers[SUMMARY] = { ...LOOKS[SUMMARY], title: { itemId: 777, name: 'Yeni' }, bannerId: '9', selectedChallengesString: '1,510008,2' };
    await press(hub, 'Save tokens');
    assert.deepEqual(hub.sent, [[PREFERENCES, { ...NOW, title: '777', bannerAccent: '9', challengeIds: [401106, 510008, 2] }]]);
  })],
  ['Profile Tweaks: the client shows a save only a moment later: the page waits for it, and the next save does not bring the old tokens back', profileOn(async (hub) => {
    takesOver(hub, 700);
    await typeInto(hub, 'Token 2', 'formal'); await hub.key('Enter');
    await press(hub, 'Save tokens');
    assert.deepEqual([(await profileNow(hub))[1], await notes(hub)], [['Formal Attire', 'Formal Attire', 'Mayhem Veteran'], ['Your tokens are saved.']]);
    await press(hub, 'Plain banner'); await press(hub, 'No border');
    assert.deepEqual([hub.sent[1][1].challengeIds, (await profileNow(hub))[0]], [[510008, 510008, 101101], ['The Tired', 'plain', 'none']]);
  })],
  ['Profile Tweaks: you leave during a save and come back: the page shows what was saved, and there is nothing left to save', profileOn(async (hub) => {
    let done;
    const saved = new Promise((ok) => { done = ok; });
    const takeOver = hub.after[PREFERENCES];
    hub.after[PREFERENCES] = async (body) => { await saved; takeOver(body); };
    await typeInto(hub, 'Token 2', 'formal'); await hub.key('Enter');
    await hub.click('.ah-profile .ah-m-btn', 'Save tokens'); await hub.wait(50);
    await comeBack(hub);
    done(); await hub.wait(300);
    assert.deepEqual([(await profileNow(hub))[1], await saveIsOff(hub)], [['Formal Attire', 'Formal Attire', 'Mayhem Veteran'], true]);
  })],
  ['Profile Tweaks: a background is found by either name and goes out with empty augments; skins you do not own only with the switch', profileOn(async (hub) => {
    await typeInto(hub, 'Background', 'rammus');
    assert.deepEqual(await offered(hub), ['Rammus', 'King Rammus']);
    await hub.key('Escape'); await flip(hub, 'Background: also offer skins you do not own');
    await typeInto(hub, 'Background', 'krom');
    assert.deepEqual(await offered(hub), ['Chrome Rammus, not owned']);
    await hub.click('.ah-match', 'Chrome Rammus'); await hub.wait(200);
    assert.deepEqual(hub.sent, [[`POST ${BACKGROUND}`, { key: 'backgroundSkinId', value: 33002 }], [`POST ${BACKGROUND}`, { key: 'backgroundSkinAugments', value: '' }]]);
    assert.equal((await profileNow(hub))[2][0], 'Chrome Rammus');
    assert.equal((await hub.saved()).profileTweaks.unlockProfileBackground, true);
  })],
  ['Profile Tweaks: English names out of reach: the client\'s own', profileOn(async (hub) => {
    assert.deepEqual((await profileNow(hub)).slice(0, 2), [['Yorgun', 'from your collection', 'by level'], ['Resmi Giyim', 'Usta', 'Gazi']]);
    await typeInto(hub, 'Background', 'kral');
    assert.deepEqual(await offered(hub), ['Kral Rammus']);
    Object.assign(hub.answers, IN_ENGLISH); await comeBack(hub);
    assert.equal((await profileNow(hub))[0][0], 'The Tired', 'the next visit asks again');
  }, {}, { [`${ENGLISH}/skins.json`]: undefined, [`${ENGLISH}/challenges.json`]: undefined })],
  ['Profile Tweaks: the English names take their time: the page works without them, and has them as soon as they come', async () => {
    let answer;
    const later = new Promise((done) => { answer = done; });
    await profileOn(async (hub) => {
      assert.deepEqual((await profileNow(hub)).slice(0, 2), [['Yorgun', 'from your collection', 'by level'], ['Resmi Giyim', 'Usta', 'Gazi']]);
      await press(hub, 'Plain banner');
      assert.equal((await profileNow(hub))[0][1], 'plain');
      await typeInto(hub, 'Token 1', 'us');
      answer(IN_ENGLISH[`${ENGLISH}/challenges.json`]); await hub.wait(150);
      assert.deepEqual([await offered(hub), await hub.eval(() => document.activeElement.value)], [['Usta, Gold'], 'us'], 'nobody takes the box away while you type');
      await hub.type('ta'); await hub.wait(80);
      assert.deepEqual(await offered(hub), ['Jack of All Champs, Gold']);
      await hub.key('Escape'); await comeBack(hub);
      assert.deepEqual((await profileNow(hub)).slice(0, 2), [['The Tired', 'plain', 'by level'], ['Formal Attire', 'Jack of All Champs', 'Mayhem Veteran']]);
      assert.equal(hub.asked.filter((url) => url.endsWith('challenges.json')).length, 1);
    }, {}, { [`${ENGLISH}/challenges.json`]: later })();
  }],
  ['Profile Tweaks: a list the client did not have is asked for again by the next search', profileOn(async (hub) => {
    const said = () => hub.eval(() => document.querySelector('.ah-matches').textContent);
    await typeInto(hub, 'Background', 'ram');
    assert.equal(await said(), 'No answer. Try again in a moment.');
    hub.answers[SKINS] = LOOKS[SKINS];
    await hub.type('m'); await hub.wait(100);
    assert.deepEqual(await offered(hub), ['Rammus', 'King Rammus']);
  }, {}, { [SKINS]: null })],
  ['Profile Tweaks: a refused save says so, and the page shows what the profile really has', profileOn(async (hub) => {
    hub.refused.add(PREFERENCES);
    await press(hub, 'Plain banner');
    assert.deepEqual(await notes(hub), ['The client refused that.']);
    assert.equal((await profileNow(hub))[0][1], 'from your collection');
    await typeInto(hub, 'Token 1', 'usta'); await hub.key('Enter'); await press(hub, 'Save tokens');
    assert.deepEqual((await hub.saved()).profileTweaks, { profileTokenIds: ['1', '2', '3'] });
    assert.deepEqual((await profileNow(hub)).slice(1), [['Formal Attire', 'Jack of All Champs', 'Mayhem Veteran'], ['King Rammus', 'Jack of All Champs', 'Jack of All Champs', 'Mayhem Veteran']], 'your choice waits for another try');
  })],
  ['Profile Tweaks: the client has no answer: the page says so, and works the next time', inHub({}, { ...IN_ENGLISH }, async (hub) => {
    await openPageOf(hub, 'Profile Tweaks'); await hub.wait(200);
    assert.equal(await hub.eval(() => document.querySelector('.ah-profile').textContent), 'The client has no answer yet. Open this page again in a moment.');
    Object.assign(hub.answers, LOOKS);
    await comeBack(hub);
    assert.equal((await profileNow(hub))[0][0], 'The Tired');
  })],
];

// ---------- Social Panel Tweaks: the friends' status ----------
const FRIENDS = '/lol-chat/v1/friends';
const person = (gameName, icon, lol, more) => ({ id: `${gameName}-${icon}@eu1.pvp.net`, puuid: `${gameName}-${icon}`, summonerId: icon, gameName, icon, product: 'league_of_legends', platformId: 'TR1', availability: 'chat', displayGroupId: 0, statusMessage: '', lol, ...more });
const mayhem = (seconds) => ({ gameStatus: 'inGame', queueId: '2400', gameMode: 'KIWI', gameQueueType: 'KIWI', timeStamp: String(Date.now() - seconds * 1000) });
const ASHE = person('Ashe', 1, mayhem(842), { availability: 'dnd' });
const GAREN = person('Garen', 2, { gameStatus: 'championSelect', queueId: '420', gameMode: 'CLASSIC', gameQueueType: 'RANKED_SOLO_5x5' }, { availability: 'dnd' });
const JINX = person('Jinx', 3, { gameStatus: 'outOfGame', queueId: '2400', gameMode: 'KIWI' }, { statusMessage: 'brb' });
const JETT = person('Jett', 4, undefined, { product: 'valorant', availability: 'dnd' });
const LIST = [ASHE, GAREN, JINX, JETT];
const CHAT_WITH = (friends) => ({ ...CHAT_IS_ON, [FRIENDS]: friends, '/lol-game-queues/v1/queues': [{ id: 2400, gameMode: 'KIWI', type: 'KIWI', category: 'PvP', name: 'ARAM: Şamata' }] });
const about = (friend) => [`${FRIENDS}/${encodeURIComponent(friend.id)}`, friend];
const showFriends = async (hub, friends) => { await hub.eval((list) => { window.social = window.social || window.sim.createSocialPage(window.sim.menu); window.social.show(list); }, friends); await hub.wait(60); };
/** What you can read in the friends list: [[name, status]…]. */
const seen = (hub) => hub.eval(() => [...document.querySelectorAll('.lol-social-roster-member')].map((row) => {
  const line = row.querySelector('.member-status > *');
  const ours = getComputedStyle(line, '::after').content;
  const theirs = getComputedStyle(line).fontSize === '0px' ? '' : line.textContent;
  return [row.querySelector('.member-name').textContent, theirs + (ours === 'none' ? '' : ours.replaceAll('"', ''))];
}));
const statuses = async (hub) => (await seen(hub)).map(([, text]) => text.replace(/\d+:\d\d$/, 'time'));
const STATUS_SWITCH = 'Friends\' status: which queue, and how long a game has been going';
const socialOn = (saved, friends, checks) => inHub({ socialPanelTweaks: saved }, CHAT_WITH(friends), async (hub) => { await showFriends(hub, friends); await checks(hub); });
const friendStatus = [
  ['Friends\' status: who plays, picks or searches gets our words, everybody else keeps the client\'s', socialOn({ enabled: true }, LIST, async (hub) => {
    assert.deepEqual(await statuses(hub), ['ARAM: Mayhem · time', 'Champ select · Solo/Duo', '“brb”', 'In Game']);
    assert.match((await seen(hub))[0].join(), /^Ashe,ARAM: Mayhem · 1[4-9]:\d\d$/);
    assert.deepEqual(hub.writes, []);
  })],
  ['Friends\' status: the time goes on while the client sends nothing', socialOn({ enabled: true }, [ASHE], async (hub) => {
    const time = async () => { const [[, text]] = await seen(hub); const [, m, s] = text.match(/(\d+):(\d\d)$/); return m * 60 + Number(s); };
    const before = await time(); await hub.wait(3100); const after = await time();
    assert.ok(after - before >= 2 && after - before <= 4, `${before} → ${after}`); // it steps with the full second, so the first step can come late
  })],
  ['Friends\' status: news about a friend, a new friend and a removed one show up', socialOn({ enabled: true }, LIST, async (hub) => {
    await hub.emit(...about({ ...JINX, lol: { gameStatus: 'inQueue', queueId: '480', gameMode: 'SWIFTPLAY', gameQueueType: 'SWIFTPLAY' } }));
    await hub.eval((friend) => window.social.reuse(2, friend), { ...JINX, lol: { gameStatus: 'inQueue' } }); await hub.wait(60);
    assert.deepEqual((await seen(hub))[2], ['Jinx', 'In queue · Swiftplay']);
    const lux = person('Lux', 9, mayhem(60), { availability: 'dnd' });
    await hub.emit(...about(lux), 'Create'); await showFriends(hub, [lux, GAREN]);
    assert.deepEqual(await statuses(hub), ['ARAM: Mayhem · time', 'Champ select · Solo/Duo']);
    await hub.emit(about(GAREN)[0], null, 'Delete'); await hub.wait(100); // who it was stands in the address
    assert.deepEqual(await statuses(hub), ['ARAM: Mayhem · time', 'In Champ Select'], 'nobody we know any more');
  })],
  ['Friends\' status: what the client says while everything is still being read is newer than the answers', async () => {
    let answerQueues;
    const slow = new Promise((done) => { answerQueues = done; });
    const searching = { ...GAREN, lol: { gameStatus: 'inQueue', queueId: '420', gameMode: 'CLASSIC', gameQueueType: 'RANKED_SOLO_5x5' } };
    await inHub({ socialPanelTweaks: { enabled: true, folderInvite: true } }, {}, async (hub) => {
      await showFriends(hub, [searching, JINX]);
      Object.assign(hub.answers, CHAT_WITH([searching, JINX]), { '/lol-game-queues/v1/queues': slow });
      await hub.emit(CHAT, LOADED); await hub.wait(100);
      await hub.emit(...about(GAREN)); await hub.emit(...about(ASHE), 'Create'); await hub.emit(about(JINX)[0], null, 'Delete'); await hub.wait(50);
      answerQueues([{ id: 420, gameMode: 'CLASSIC', type: 'RANKED_SOLO_5x5', category: 'PvP', name: 'x' }]); await hub.wait(150);
      await showFriends(hub, [GAREN, ASHE, { ...JINX, lol: { ...ASHE.lol } }]);
      assert.deepEqual(await statuses(hub), ['Champ select · Solo/Duo', 'ARAM: Mayhem · time', 'In Game']);
    })();
  }],
  ['Friends\' status: one friend with a status that makes no sense: the others still get theirs, and nobody somebody else\'s', socialOn({ enabled: true }, [ASHE, GAREN], async (hub) => {
    const errors = [];
    const odd = person('Odd', 8, { gameStatus: { toString: 1, valueOf: 1 } });
    await hub.emit(...about(odd), 'Create'); await hub.emit(...about(JINX), 'Create');
    await hub.eval((first, second) => { window.social.reuse(0, first); window.social.reuse(1, second); }, { ...odd, lol: { gameStatus: 'inGame' } }, GAREN); await hub.wait(60);
    assert.deepEqual(await statuses(hub), ['In Game', 'Champ select · Solo/Duo']);
    errors.push(...hub.errors.splice(0));
    assert.ok(errors.length && errors.every((text) => /a friend's row/.test(text)), errors.join());
  })],
  ['Friends\' status: a row that gets another friend while you scroll shows nothing of the one before, not even for a moment', socialOn({ enabled: true }, [ASHE, GAREN], async (hub) => {
    const spectating = person('Ekko', 7, { gameStatus: 'spectating' }, { availability: 'dnd' });
    await hub.emit(...about(spectating)); await hub.emit(...about(JINX)); await hub.wait(60);
    assert.deepEqual(await statuses(hub), ['ARAM: Mayhem · time', 'Champ select · Solo/Duo']);
    const right = await hub.eval(async (first, second) => {
      window.social.reuse(0, first); window.social.reuse(1, second);
      await Promise.resolve(); // before the page is painted again
      return [...document.querySelectorAll('.member-status > *')].map((line) => getComputedStyle(line, '::after').content);
    }, spectating, JINX);
    assert.deepEqual(right, ['none', 'none']);
    assert.deepEqual(await seen(hub), [['Ekko', 'In Lobby'], ['Jinx', '“brb”']]);
  })],
  ['Friends\' status: two friends with the same name: the picture tells them apart, and if it cannot, the client\'s words stay', async () => {
    const twin = (icon, lol) => person('Ashe', icon, lol, { availability: 'dnd', id: `twin-${icon}-${lol.gameStatus}` });
    await socialOn({ enabled: true }, [twin(1, mayhem(60)), twin(2, GAREN.lol)], async (hub) => assert.deepEqual(await statuses(hub), ['ARAM: Mayhem · time', 'Champ select · Solo/Duo']))();
    await socialOn({ enabled: true }, [twin(1, mayhem(60)), twin(1, GAREN.lol)], async (hub) => assert.deepEqual(await statuses(hub), ['In Game', 'In Champ Select']))();
  }],
  ['Friends\' status: its switch works at once; off, every row is as the client wrote it', socialOn({ enabled: false }, LIST, async (hub) => {
    const theirs = ['In Game', 'In Champ Select', '“brb”', 'In Game'];
    assert.deepEqual(await statuses(hub), theirs);
    await openPageOf(hub, 'Social Panel Tweaks');
    assert.deepEqual((await labels(hub))[0], [STATUS_SWITCH, 'false']);
    await flip(hub, STATUS_SWITCH); await hub.wait(150);
    assert.deepEqual(await statuses(hub), ['ARAM: Mayhem · time', 'Champ select · Solo/Duo', '“brb”', 'In Game']);
    await flip(hub, STATUS_SWITCH); await hub.wait(50);
    assert.deepEqual([await statuses(hub), await hub.eval(() => document.querySelectorAll('[data-ah-status]').length), (await hub.saved()).socialPanelTweaks], [theirs, 0, { enabled: false }]);
  })],
  ['Friends\' status: the client builds its list anew: our words are back; chat that comes late is no problem', inHub({ socialPanelTweaks: { enabled: true } }, {}, async (hub) => {
    await showFriends(hub, LIST);
    assert.equal((await statuses(hub))[0], 'In Game', 'nobody known yet');
    Object.assign(hub.answers, CHAT_WITH(LIST)); await hub.emit(CHAT, LOADED); await hub.wait(150);
    assert.equal((await statuses(hub))[0], 'ARAM: Mayhem · time');
    await hub.eval(() => window.social.again()); await hub.wait(60);
    assert.equal((await statuses(hub))[0], 'ARAM: Mayhem · time');
  })],
];

// ---------- Social Panel Tweaks: who is together ----------
const LOBBY = '/lol-lobby/v2/lobby';
const LINE_SWITCH = 'A coloured line for friends who are together: in one game, in an open lobby, or in yours';
const openLobby = (partyId) => ({ gameStatus: 'hosting_NORMAL', ptyType: 'open', pty: JSON.stringify({ partyId, queueId: 400, summoners: [1, 2], maxPlayers: 5 }) });
const IN_LOBBY = { gameStatus: 'hosting_NORMAL', ptyType: 'closed', pty: '' };
const LUX = person('Lux', 11, openLobby('p1')), VI = person('Vi', 12, openLobby('p1')), ZED = person('Zed', 13, { ...mayhem(60), gameId: '7' }), LEE = person('Lee', 14, IN_LOBBY);
/** The colour of our line at each row, null without one. */
const lines = (hub) => hub.eval(() => [...document.querySelectorAll('.lol-social-roster-member .open-party-indicator')].map((mark) => {
  const { content, backgroundColor } = getComputedStyle(mark, '::after');
  return content === 'none' ? null : backgroundColor;
}));
const myLobby = (...friends) => ({ localMember: { allowedInviteOthers: true, puuid: 'me', summonerId: 42 }, members: [{ puuid: 'me', summonerId: 42 }, ...friends.map(({ puuid, summonerId }) => ({ puuid, summonerId }))], invitations: [] });
const together = [
  ['Friends who are together: the same line at their rows, another one for another group, gone when they part', socialOn({ partyGroup: true }, [LUX, ZED, VI, LEE], async (hub) => {
    const [lux, zed, vi, lee] = await lines(hub);
    assert.ok(lux && lux === vi, `${lux} ${vi}`);
    assert.deepEqual([zed, lee], [null, null]);
    assert.deepEqual(await statuses(hub), ['open lobby', 'In Game', 'open lobby', 'In Lobby'], 'the words are another switch');
    await hub.emit(...about({ ...LEE, lol: { ...mayhem(30), gameId: 7 } })); await hub.wait(50);
    const now = await lines(hub);
    assert.ok(now[1] && now[1] === now[3] && now[1] !== lux);
    assert.equal(now[0], lux, 'the first group keeps its colour');
    await hub.emit(...about({ ...VI, lol: { gameStatus: 'outOfGame' } })); await hub.wait(50);
    assert.deepEqual((await lines(hub)).map(Boolean), [false, true, false, true]);
  })],
  ['Friends who are together: a friend in your own lobby or your own game, also when the lobby is closed', inHub({ socialPanelTweaks: { partyGroup: true } }, { ...CHAT_WITH([LEE, ZED]), [ME]: { puuid: 'me', availability: 'chat', lol: IN_LOBBY }, [LOBBY]: myLobby(LEE) }, async (hub) => {
    await showFriends(hub, [LEE, ZED]);
    assert.deepEqual((await lines(hub)).map(Boolean), [true, false]);
    await hub.emit(LOBBY, myLobby()); await hub.wait(50);
    assert.deepEqual((await lines(hub)).map(Boolean), [false, false], 'he left');
    await hub.emit(LOBBY, null, 'Delete'); await hub.emit(ME, { puuid: 'me', availability: 'dnd', lol: { ...mayhem(5), gameId: '7' } }); await hub.wait(50);
    assert.deepEqual((await lines(hub)).map(Boolean), [false, true]);
  })],
  ['Friends who are together: its switch works at once and leaves nothing behind', socialOn({}, [LUX, VI], async (hub) => {
    assert.deepEqual(await lines(hub), [null, null], 'off for new users');
    await openPageOf(hub, 'Social Panel Tweaks');
    await flip(hub, LINE_SWITCH); await hub.wait(150);
    assert.deepEqual((await lines(hub)).map(Boolean), [true, true]);
    await flip(hub, STATUS_SWITCH); await hub.wait(50); await flip(hub, LINE_SWITCH); await hub.wait(50);
    assert.deepEqual([await lines(hub), await statuses(hub)], [[null, null], ['Lobby 2/5 · Draft', 'Lobby 2/5 · Draft']], 'the other one goes on');
    await flip(hub, STATUS_SWITCH);
    assert.equal(await hub.eval(() => document.querySelectorAll('[data-ah-status], [data-ah-group]').length), 0);
    assert.deepEqual((await hub.saved()).socialPanelTweaks, { partyGroup: false, enabled: false });
  })],
];

// ---------- Social Panel Tweaks: inviting a folder ----------
const INVITE = 'POST /lol-lobby/v2/lobby/invitations';
const INVITE_SWITCH = 'Invite a whole folder: right-click its name';
const GROUPS = [{ id: 1, name: 'Ekip', isMetaGroup: false }, { id: 0, name: '**Default', isMetaGroup: false }];
const team = (gameName, icon, more) => person(gameName, icon, { gameStatus: 'outOfGame' }, { displayGroupId: 1, ...more });
const TEAM = [team('Ari', 21), team('Bel', 22, { availability: 'away' }), team('Cho', 23, { availability: 'dnd' }), team('Dee', 24, { displayGroupId: 0 })];
const rightClick = async (hub, name) => { await hub.clickAt(...await hub.find('.group-label-locale-direction-override', name), 1, 'right'); await hub.wait(50); };
const folderOn = (saved, answers, checks) => inHub({ socialPanelTweaks: saved }, { ...CHAT_WITH(TEAM), [ME]: { puuid: 'me', summonerId: 42, availability: 'chat', product: 'league_of_legends', platformId: 'TR1', lol: { gameStatus: 'outOfGame' } }, '/lol-chat/v1/friend-groups': GROUPS, ...answers },
  async (hub) => { await showFriends(hub, ['Ekip', ...TEAM.slice(0, 3), 'Genel', TEAM[3], 'Çevrimdışı']); await hub.wait(100); await checks(hub); });
const folderInvite = [
  ['Inviting a folder: the client\'s entries stay, ours is below them with the number; a click invites exactly those friends', folderOn({ folderInvite: true }, { [LOBBY]: myLobby() }, async (hub) => {
    await rightClick(hub, 'Ekip');
    assert.deepEqual(await menuEntries(hub), ['Rename Folder', 'Delete Folder', 'Invite everyone online (2)']);
    assert.deepEqual(hub.sent, []);
    await clickEntry(hub, 'Invite everyone'); await hub.wait(150);
    assert.deepEqual([hub.sent, await notes(hub), await menuEntries(hub)], [[[INVITE, [{ toSummonerId: 21 }, { toSummonerId: 22 }]]], ['2 friends invited.'], null]);
    await rightClick(hub, 'Ekip'); await clickEntry(hub, 'Rename'); await hub.wait(50);
    assert.deepEqual([await hub.eval(() => window.social.chosen), hub.sent.length], [['Rename Folder'], 1]);
    await rightClick(hub, 'Genel');
    assert.deepEqual(await menuEntries(hub), ['(Rename Folder)', '(Delete Folder)', 'Invite everyone online (1)'], 'the default folder too');
  })],
  ['Inviting a folder: a name with a space at its end is still that folder; the client\'s group of everybody offline gets no entry', folderOn({ folderInvite: true }, { [LOBBY]: myLobby(), '/lol-chat/v1/friend-groups': [{ id: 1, name: 'Ekip ', isMetaGroup: false }, GROUPS[1]] }, async (hub) => {
    await rightClick(hub, 'Ekip');
    await clickEntry(hub, 'Invite everyone'); await hub.wait(150);
    assert.deepEqual(hub.sent, [[INVITE, [{ toSummonerId: 21 }, { toSummonerId: 22 }]]]);
    await rightClick(hub, 'Çevrimdışı');
    assert.deepEqual(await menuEntries(hub), ['(Rename Folder)', '(Delete Folder)']);
  })],
  ['Inviting a folder: a folder made or renamed a moment ago is known; one nobody knows gets no entry', folderOn({ folderInvite: true }, { [LOBBY]: myLobby() }, async (hub) => {
    await hub.eval(() => { document.querySelector('.group-label-locale-direction-override').textContent = 'Yeni'; });
    await rightClick(hub, 'Yeni');
    assert.deepEqual(await menuEntries(hub), ['Rename Folder', 'Delete Folder']);
    await hub.eval(() => window.sim.menu.close());
    hub.answers['/lol-chat/v1/friend-groups'] = [{ ...GROUPS[0], name: 'Yeni' }, GROUPS[1]]; await hub.emit('/lol-chat/v1/friend-groups/1', { ...GROUPS[0], name: 'Yeni' }); await hub.wait(100);
    await rightClick(hub, 'Yeni');
    assert.equal((await menuEntries(hub))[2], 'Invite everyone online (2)');
  })],
  ['Inviting a folder: grey, with the reason, while it cannot work', folderOn({ folderInvite: true }, {}, async (hub) => {
    await rightClick(hub, 'Ekip');
    assert.equal((await menuEntries(hub))[2], '(Invite everyone online: open a lobby first)');
    await hub.eval(() => window.sim.menu.close());
    await hub.emit(LOBBY, { ...myLobby(), localMember: { allowedInviteOthers: false } }); await rightClick(hub, 'Ekip');
    assert.equal((await menuEntries(hub))[2], '(Invite everyone online: this lobby does not allow it)');
    await hub.eval(() => window.sim.menu.close());
    await hub.emit(LOBBY, myLobby(TEAM[0], TEAM[1])); await rightClick(hub, 'Ekip');
    assert.equal((await menuEntries(hub))[2], '(Invite everyone online: nobody is free)');
    await clickEntry(hub, 'Invite everyone'); await hub.wait(100);
    assert.deepEqual(hub.sent, []);
  })],
  ['Inviting a folder: the client refuses: it says so', folderOn({ folderInvite: true }, { [LOBBY]: myLobby() }, async (hub) => {
    hub.refused.add(INVITE);
    await rightClick(hub, 'Ekip'); await clickEntry(hub, 'Invite everyone'); await hub.wait(150);
    assert.deepEqual(await notes(hub), ['The client refused the invitations.']);
  })],
  ['Inviting a folder: switched off: the client\'s own menu; other right clicks are never touched', folderOn({ enabled: true }, { [LOBBY]: myLobby() }, async (hub) => {
    await rightClick(hub, 'Ekip');
    assert.deepEqual(await menuEntries(hub), ['Rename Folder', 'Delete Folder']);
    await hub.eval(() => window.sim.menu.close());
    await openPageOf(hub, 'Social Panel Tweaks'); await flip(hub, INVITE_SWITCH); await hub.key('Escape'); await hub.wait(150);
    await rightClick(hub, 'Ekip');
    assert.equal((await menuEntries(hub)).length, 3);
    await hub.eval(() => window.sim.menu.close());
    await hub.clickAt(...await hub.find('.member-name', 'Ari'), 1, 'right'); await hub.wait(50);
    assert.equal(await menuEntries(hub), null);
  })],
];

// ---------- Social Panel Tweaks: folding the sidebar ----------
const FOLD_SWITCH = 'A button that folds the friends list away: move the mouse to its left border';
const FULL_REST = { window: 1280, root: [0, 0, 1280, 720], main: [1, 0, 1055, 719], bar: [1, 0, 1055, 80], buttons: [1152, 6, 117, 18] };
const FULL = { ...FULL_REST, sidebar: [1056, 0, 223, 719], sidebarShows: true };
const CROPPED = { ...FULL_REST, window: 1057, root: [0, 0, 1057, 720], sidebarShows: false, buttons: [929, 6, 117, 18] };
const pageNow = (hub) => hub.eval(() => window.client.look());
const resizes = (hub) => hub.eval(() => window.client.resized.splice(0));
/** The arrow: null if it is not on the page or cannot be seen, else what it says. */
const arrow = (hub) => hub.eval(() => { const node = document.getElementById('ah-fold'); return node && !node.hidden && getComputedStyle(node).opacity === '1' ? node.getAttribute('aria-label') : null; });
const nearBorder = async (hub, x = 1036) => { await hub.moveTo(x, 300); await hub.wait(250); };
const clickArrow = async (hub, x) => { await nearBorder(hub, x); await hub.click('#ah-fold'); await hub.wait(400); };
const leftovers = (hub) => hub.eval(() => document.querySelectorAll('#ah-fold, #ah-fold-style').length);
const foldOn = (saved, checks, page = {}) => inHub({ socialPanelTweaks: { sidebarToggle: true, ...saved } }, {}, async (hub) => {
  await hub.eval((options) => { window.client = window.sim.createClientPage(options); }, page); await hub.wait(200);
  await checks(hub);
});
const folding = [
  ['Folding the sidebar: the arrow shows only near the border and is in nobody\'s way; a click folds, the next one unfolds, both are saved', foldOn({}, async (hub) => {
    assert.deepEqual([await pageNow(hub), await resizes(hub), await arrow(hub)], [FULL, [], null]);
    await hub.click('#under'); // a button of the client in the arrow's zone
    assert.equal(await hub.eval(() => document.activeElement.id), 'under');
    await nearBorder(hub);
    assert.equal(await arrow(hub), 'Fold the friends list away');
    await hub.moveTo(500, 300); await hub.wait(250);
    assert.equal(await arrow(hub), null);
    await clickArrow(hub);
    assert.deepEqual([(await pageNow(hub)).sidebarShows, (await hub.saved()).socialPanelTweaks.isCollapsed], [false, true]);
    await nearBorder(hub);
    assert.equal(await arrow(hub), 'Show the friends list');
    await clickArrow(hub);
    assert.deepEqual([await pageNow(hub), (await hub.saved()).socialPanelTweaks.isCollapsed], [FULL, false]);
  })],
  ['Folding the sidebar: the mouse leaves the window from the arrow\'s zone: the arrow does not stay behind', foldOn({ isCollapsed: true }, async (hub) => {
    await nearBorder(hub);
    assert.equal(await arrow(hub), 'Show the friends list');
    await hub.moveTo(1100, 300); await hub.wait(250);
    assert.equal(await arrow(hub), null);
  })],
  ['Folding the sidebar, crop: the window gets narrower, the main part stays as it is, the window buttons move along', foldOn({ isCollapsed: true }, async (hub) => {
    assert.deepEqual(await resizes(hub), [[1057, 720]]);
    const { sidebar, ...rest } = await pageNow(hub);
    assert.deepEqual(rest, CROPPED);
    assert.deepEqual(sidebar.slice(2), FULL.sidebar.slice(2), 'the list keeps its size, so it need not be built anew');
    await clickArrow(hub);
    assert.deepEqual([await resizes(hub), await pageNow(hub)], [[[1280, 720]], FULL]);
  })],
  ['Folding the sidebar, stretch: the page fills the window, whose size stays', foldOn({ isCollapsed: true, collapseMethod: 'stretch' }, async (hub) => {
    const { sidebar, ...rest } = await pageNow(hub);
    assert.deepEqual(rest, { ...FULL_REST, main: [1, 0, 1278, 719], bar: [1, 0, 1278, 80], sidebarShows: false });
    await clickArrow(hub, 1260);
    assert.deepEqual([await pageNow(hub), await resizes(hub)], [FULL, []]);
  })],
  ['Folding the sidebar, slide: it is gone, everything else stays where it is', foldOn({ isCollapsed: true, collapseMethod: 'slide' }, async (hub) => {
    await hub.wait(300);
    const { sidebar, ...rest } = await pageNow(hub);
    assert.deepEqual([rest, sidebar[0]], [{ ...FULL_REST, sidebarShows: false }, 1279]);
    await clickArrow(hub);
    assert.deepEqual([await pageNow(hub), await resizes(hub)], [FULL, []]);
  })],
  ['Folding the sidebar: champ select and other full-screen views get the whole window, afterwards it is folded again', foldOn({ isCollapsed: true }, async (hub) => {
    await resizes(hub); await nearBorder(hub);
    await hub.eval(() => window.client.openFullScreen()); await hub.wait(200);
    const { window, root, buttons } = await pageNow(hub);
    assert.deepEqual([await resizes(hub), window, root, buttons, await arrow(hub)], [[[1280, 720]], 1280, FULL.root, FULL.buttons, null]);
    await hub.eval(() => window.client.closeFullScreen()); await hub.wait(200);
    const { sidebar, ...rest } = await pageNow(hub);
    assert.deepEqual([await resizes(hub), rest, (await hub.saved()).socialPanelTweaks.isCollapsed], [[[1057, 720]], CROPPED, true]);
  })],
  ['Folding the sidebar: saved as folded, at the start: it waits until there is something in the sidebar', foldOn({ isCollapsed: true }, async (hub) => {
    assert.deepEqual([await resizes(hub), await leftovers(hub)], [[], 0]);
    await hub.eval(() => window.client.fillSidebar()); await hub.wait(200);
    assert.deepEqual([await resizes(hub), (await pageNow(hub)).window], [[[1057, 720]], 1057]);
  }, { sidebar: '' })],
  ['Folding the sidebar: the client\'s loading screen gets the whole window, at the start and after a game; when it is gone, the list folds', foldOn({ isCollapsed: true }, async (hub) => {
    assert.deepEqual([await resizes(hub), (await pageNow(hub)).window], [[], 1280]);
    const loading = async (open) => { await hub.eval((on) => (on ? window.client.openLoadingScreen() : window.client.closeLoadingScreen()), open); await hub.wait(200); return resizes(hub); };
    assert.deepEqual([await loading(false), (await pageNow(hub)).window], [[[1057, 720]], 1057]);
    assert.deepEqual([await loading(true), (await pageNow(hub)).window], [[[1280, 720]], 1280]);
    assert.deepEqual(await loading(false), [[1057, 720]]);
  }, { loading: true })],
  ['Folding the sidebar: the client gives its window the full size again, for example with a new zoom: ours goes out again', foldOn({ isCollapsed: true }, async (hub) => {
    await resizes(hub);
    await hub.resize(1280, 720); await hub.wait(300);
    assert.deepEqual([await resizes(hub), (await pageNow(hub)).window], [[[1057, 720]], 1057]);
    await hub.resize(160, 28); await hub.wait(300); // minimised
    assert.deepEqual(await resizes(hub), []);
  })],
  ['Folding the sidebar: the chat stays beside the border and gets its own place back, even if it first opened while the list was away', async () => {
    const chatGap = (hub, button) => hub.eval((at) => { if (at) window.client.openChat(at); return window.client.chatGap(); }, button);
    await foldOn({}, async (hub) => { // it was open already
      assert.equal(await chatGap(hub, 1056), 224);
      await clickArrow(hub);
      assert.equal(await chatGap(hub), 1);
      await clickArrow(hub);
      assert.equal(await chatGap(hub), 224);
    })();
    await foldOn({ isCollapsed: true }, async (hub) => {
      assert.equal(await chatGap(hub, 1056), 1);
      await hub.eval(() => window.client.openFullScreen()); await hub.wait(200);
      assert.equal(await chatGap(hub, 1242), 38);
      await hub.eval(() => window.client.closeFullScreen()); await hub.wait(200);
      assert.equal(await chatGap(hub, 1056), 1);
      await clickArrow(hub);
      assert.equal(await chatGap(hub, 1056), 224);
    })();
  }],
  ['Folding the sidebar: another way of folding is used at once; the switch gives everything back', foldOn({ isCollapsed: true }, async (hub) => {
    await openPageOf(hub, 'Social Panel Tweaks');
    assert.deepEqual((await labels(hub)).slice(3), [[FOLD_SWITCH, 'true'], ['How it folds', 'Crop: the window gets narrower']]);
    await resizes(hub);
    await hub.eval(() => document.querySelector('.ah-m-page:not([hidden]) .ah-select').focus()); await hub.key('ArrowDown'); await hub.wait(200);
    assert.deepEqual([await resizes(hub), (await pageNow(hub)).main[2]], [[[1280, 720]], 1278]);
    await flip(hub, FOLD_SWITCH); await hub.wait(200);
    assert.deepEqual([await pageNow(hub), await leftovers(hub)], [FULL, 0]);
    assert.deepEqual((await hub.saved()).socialPanelTweaks, { sidebarToggle: false, isCollapsed: true, collapseMethod: 'stretch' });
  })],
  ['Folding the sidebar: the hub is unloaded while it is folded: full size, nothing of ours is left', foldOn({ isCollapsed: true }, async (hub) => {
    await resizes(hub);
    await hub.eval(() => window.sim.hub.unload()); await hub.wait(200);
    assert.deepEqual([await resizes(hub), await pageNow(hub), await leftovers(hub)], [[[1280, 720]], FULL, 0]);
  })],
  ['Folding the sidebar: Tab reaches the arrow, Enter works', foldOn({}, async (hub) => {
    await hub.eval(() => document.getElementById('ah-fold').focus()); await hub.key('Tab'); await hub.key('Tab', ['Shift']); await hub.wait(250);
    assert.equal(await arrow(hub), 'Fold the friends list away');
    await hub.key('Enter'); await hub.wait(200);
    assert.equal((await pageNow(hub)).sidebarShows, false);
  })],
  ['Folding the sidebar: a client that cannot resize its window: no error', foldOn({}, async (hub) => {
    await hub.eval(() => { delete window.riotInvoke; });
    await clickArrow(hub);
    assert.equal((await pageNow(hub)).sidebarShows, false);
  })],
];

// ---------- all of them ----------
const goodbye = [
  ['Switching off or unloading while news from the client is still on its way does no harm', async () => {
    const saved = { customOnlineStatus: { enabled: true, status: 'offline' }, socialPanelTweaks: { enabled: true, partyGroup: true, folderInvite: true } };
    const news = [[ME, { availability: 'away', lol: {} }], [CHAT, { sessionState: 'disconnected' }], [CHAT, LOADED], [PHASE, 'InProgress'], [FRIENDS, LIST], about(JINX), [LOBBY, myLobby()], ['/lol-chat/v1/friend-groups', GROUPS]];
    await inHub(saved, CHAT_WITH(LIST), async (hub) => {
      await showFriends(hub, LIST); await openPageOf(hub, 'Custom Online Status');
      const switchOff = (page, label) => hub.eval((events, tab, name) => {
        [...document.querySelectorAll('.ah-m-list .ah-m-tab')].find((e) => e.textContent === tab).click();
        for (const event of events) window.sim.emit(...event);
        document.querySelector(`.ah-m-page:not([hidden]) [aria-label="${name}"]`).click();
      }, news, page, label);
      await switchOff('Custom Online Status', 'Enable Custom Online Status');
      for (const label of [STATUS_SWITCH, LINE_SWITCH, INVITE_SWITCH]) await switchOff('Social Panel Tweaks', label);
      await hub.wait(200);
    })();
    await inHub(saved, CHAT_WITH(LIST), async (hub) => {
      await showFriends(hub, LIST);
      await hub.eval((events) => { for (const event of events) window.sim.emit(...event); window.sim.hub.unload(); }, news);
      await hub.wait(200);
      assert.equal(await hub.eval(() => document.querySelectorAll('[data-ah-status], [data-ah-group], #ah-friends').length), 0);
      assert.deepEqual(await hub.eval(() => window.sim.live()), [], 'nobody listens any more');
    })();
  }],
];

const only = process.argv[2] || '';
const failed = await runChecks([...onlineStatus, ...profileLook, ...friendStatus, ...together, ...folderInvite, ...folding, ...goodbye].filter(([name]) => name.includes(only)));
process.exit(failed ? 1 : 0);
