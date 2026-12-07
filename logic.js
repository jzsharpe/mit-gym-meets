/*
 * Shared meet logic: questions, templates, seed data and the read/write handlers.
 *
 * Demo mode runs every handler here against browser storage. With Firebase, api.js uses the
 * coordinator handlers here and does signups itself; firestore.rules is what actually enforces
 * who can see and change what.
 */

var ML = (function () {
  // ---------- Reference lists ----------
  var DISCIPLINES = ['WAG', 'MAG', 'T&T'];
  var EVENTS = {
    WAG: ['Vault', 'Bars', 'Beam', 'Floor'],
    MAG: ['Floor', 'Pommel', 'Rings', 'Vault', 'P-Bars', 'High Bar']
  };
  var LEVELS = {
    WAG: ['Xcel Silver', 'Xcel Gold', 'Xcel Platinum', 'Xcel Diamond', 'Xcel Sapphire', 'UCG Infinity'],
    MAG: ['Developmental', 'Intermediate', 'Advanced']
  };
  // Coordinators can change the WAG/MAG level lists (Coordinator → Season → Levels); those
  // are kept in settings.levels and used in place of the defaults above.
  var levelOverride = {};
  function setLevels(l) { levelOverride = l || {}; }
  // With a meet: only the levels that meet offers (meet.levels[d]); none chosen means all of them.
  function levelsFor(d, meet) {
    var l = levelOverride[d];
    var all = (l && l.length) ? l : LEVELS[d];
    var only = meet && meet.levels && meet.levels[d];
    return (only && only.length) ? only : all;
  }
  var TT_EVENTS = ['Double Mini', 'Trampoline', 'Power Tumbling', 'Synchronized Trampoline'];
  var TT_LEVELS = ['Not competing', 'New Flyer', 'Intermediate Flyer', 'High Flyer'];
  var UCG_CATEGORIES = ['Men+', 'Women+'];
  var PRIORITY = ['Really want to compete', "If there's a spot", "Won't compete"];

  var ROLE_LABELS = { coord: 'Meet coordinators', treas: 'Treasurers', social: 'Social chair', exec: 'Exec' };
  var OWNER_GROUPS = ['Meet coords', 'Treasurers', 'Social chair', 'Exec'];

  // ---------- Question library ----------
  // type: choice | multi | text | longtext | date | compete | priority
  // private: true → only coordinators (and the athlete) can see the answer.
  // showIf: { q: <question id>, in: [values] } → only asked when another answer matches.
  var Q = {
    compete: { id: 'compete', type: 'compete', label: 'What are you competing?', required: true,
      help: 'Pick your level and every event you want to compete.' },
    drive: { id: 'drive', type: 'choice', label: 'Are you able and willing to drive one of the cars if needed?', options: ['Yes', 'No'] },
    attending: { id: 'attending', type: 'choice', label: 'Are you attending?', required: true,
      options: ['Yes, competing', 'Yes, volunteering', 'No'],
      help: "If you're not competing, can you come help? We need volunteers to judge and set up." },
    alum: { id: 'alum', type: 'choice', label: 'Alum or student?', required: true, options: ['Student', 'Alumni'] },
    gradYear: { id: 'gradYear', type: 'text', label: 'Graduation year', showIf: { q: 'alum', in: ['Alumni'] } },
    dinner: { id: 'dinner', type: 'choice', label: 'Will you come to the team dinner?', required: true, options: ['Yes!', 'Not sure yet', 'Nope'] },
    priority: { id: 'priority', type: 'priority', label: 'Which events do you most want to compete?', required: true,
      help: "For time, we can't all compete every event. Tell us what you want most.",
      showIf: { q: 'attending', in: ['Yes, competing'] } },
    participation: { id: 'participation', type: 'choice', label: 'How will you be taking part?', required: true,
      options: ['Competing and volunteering', 'Volunteering only', "Can't make it"],
      help: 'We need every team member to fill this out, whether or not you compete.' },
    competeIfCompeting: { id: 'compete', type: 'compete', label: 'What are you competing?', required: true,
      showIf: { q: 'participation', in: ['Competing and volunteering'] } },
    sessions: { id: 'sessions', type: 'multi', label: 'Which times can you volunteer? Pick every one that works.', required: true,
      options: ['Setup', 'Session 1', 'Session 2', 'Session 3', 'Session 4', 'Teardown', 'Not available'] },
    unavail: { id: 'unavail', type: 'text', label: "If you're not available for some of it, tell us why", private: true },
    volunteer: { id: 'volunteer', type: 'choice', label: 'Can you volunteer?', required: true, options: ['Yes', 'No'] },
    volunteerSessions: { id: 'sessions', type: 'multi', label: 'Which times can you help? Pick every one that works.', required: true,
      options: ['Setup (morning)', 'Morning session', 'Afternoon session', 'Teardown'], showIf: { q: 'volunteer', in: ['Yes'] } },
    volunteerJobs: { id: 'jobs', type: 'multi', label: 'Any jobs you would like?', options: ['Check-in / tickets', 'Scoring table', 'Running scores', 'Judges’ table helper', 'Setup / teardown', 'Anything'],
      showIf: { q: 'volunteer', in: ['Yes'] } },
    legalName: { id: 'legalName', type: 'text', label: 'Full legal name (as on the ID you will use at the airport)', required: true, private: true },
    dob: { id: 'dob', type: 'date', label: 'Date of birth', required: true, private: true },
    phone: { id: 'phone', type: 'text', label: 'Phone number', required: true, private: true },
    genderFlight: { id: 'genderFlight', type: 'choice', label: 'Gender for flight (must match your ID)', required: true, private: true, options: ['Female', 'Male', 'X'] },
    ucgName: { id: 'ucgName', type: 'text', label: 'Name for UCG registration, if different from your legal name' },
    studentStatus: { id: 'studentStatus', type: 'choice', label: 'Student status', required: true, options: ['Student', 'Non-student (alumni / staff)'],
      help: 'Grad students can choose either.' },
    genderUcg: { id: 'genderUcg', type: 'choice', label: 'Gender for UCG', required: true, options: ['Female', 'Male', 'Other'], private: true },
    ucgCategory: { id: 'ucgCategory', type: 'category', label: 'Which UCG category for each discipline?', required: true, private: true,
      help: 'Since you picked Other, tell us whether to register you as Men+ or Women+ in each discipline you compete.',
      showIf: { q: 'genderUcg', in: ['Other'] } },
    comments: { id: 'comments', type: 'longtext', label: 'Comments or questions', private: true,
      help: 'Anything we should know about this meet?' }
  };

  function copy(x) { return JSON.parse(JSON.stringify(x)); }

  // Questions a coordinator can add from the form builder's library.
  var LIBRARY = ['compete', 'drive', 'attending', 'alum', 'gradYear', 'dinner', 'priority', 'participation', 'sessions', 'unavail',
    'volunteer', 'volunteerJobs', 'legalName', 'dob', 'phone', 'genderFlight', 'ucgName', 'studentStatus', 'genderUcg', 'ucgCategory', 'comments'];

  // ---------- Templates: default questions + default checklist ----------
  // Task: [title, days before the meet, owner, note]
  var TEMPLATES = {
    away: { name: 'Away meet', signup: true,
      questions: ['compete', 'drive', 'comments'],
      tasks: [
        ['Confirm participation with host', 60, 'Meet coords', 'As soon as exec agrees to go'],
        ['Open signups and announce on Slack', 35, 'Meet coords', ''],
        ['Add competitors to a dedicated Slack channel', 21, 'Meet coords', ''],
        ['Register on the host’s site (2 days before their deadline)', 14, 'Meet coords', ''],
        ['Car rentals', 10, 'Treasurers', ''],
        ['Travel roster (to MIT)', 10, 'Meet coords', ''],
        ['Send roster to host and pay', 7, 'Meet coords', ''],
        ['Send out logistics info', 7, 'Meet coords', ''],
        ['Food bag', 1, 'Social chair', '']
      ] },
    home: { name: 'Home / Alumni meet', signup: true,
      questions: ['attending', 'alum', 'gradYear', 'dinner', 'priority', 'comments'],
      tasks: [
        ['Request athletic trainer for event', 150, 'Meet coords', ''],
        ['Open signups and announce on Slack', 40, 'Meet coords', ''],
        ['Plan the dinner', 30, 'Meet coords', 'Reservation for ~30'],
        ['Email judges (from template)', 22, 'Meet coords', ''],
        ['Plan fun contests', 16, 'Exec', ''],
        ['Poke people who haven’t signed up', 11, 'Meet coords', ''],
        ['Update volunteer docs', 9, 'Meet coords', ''],
        ['Check-in email with judges', 8, 'Meet coords', ''],
        ['Make lineups', 7, 'Meet coords', ''],
        ['Send lineups and volunteer assignments to team', 7, 'Meet coords', ''],
        ['Confirm setup with DAPER and request tables', 5, 'Meet coords', ''],
        ['Assign volunteers', 5, 'Meet coords', 'Rotate volunteers so lots of people learn'],
        ['Print scorecards and lineups', 2, 'Meet coords', ''],
        ['Print judge cheat sheets', 2, 'Meet coords', ''],
        ['Judge contracts', 2, 'Treasurers', ''],
        ['Send out live stream link', 2, 'Social chair', ''],
        ['Fun awards', 2, 'Meet coords', ''],
        ['Food bag', 2, 'Social chair', ''],
        ['Volunteer training', 2, 'Meet coords', ''],
        ['Hand out uniforms', 0, 'Exec', '']
      ] },
    regionals: { name: 'Regionals (hosting)', signup: true,
      questions: ['participation', 'competeIfCompeting', 'sessions', 'unavail', 'comments'],
      tasks: [
        ['Open signups for whole team — make volunteer expectations clear', 63, 'Meet coords', ''],
        ['Send meet details and session preference form to other teams', 63, 'Meet coords', ''],
        ['Social media post and UCG repost', 63, 'Social chair', ''],
        ['Poke people who haven’t filled out the form', 28, 'Meet coords', ''],
        ['Buy vault tape', 28, 'Treasurers', ''],
        ['Judge info for UCG sanction', 21, 'Meet coords', ''],
        ['Email judges (from template) — ask dietary preferences', 18, 'Meet coords', ''],
        ['Update registration on UCG website', 18, 'Meet coords', ''],
        ['Make dedicated Slack channel', 18, 'Meet coords', ''],
        ['Live stream plan', 14, 'Social chair', 'Skipped in 2026: unreliable, needs 4 volunteers'],
        ['Send judge info to treasurers for payment', 12, 'Meet coords', ''],
        ['Confirm curtain, tables and parking list with DAPER', 5, 'Meet coords', '7 judging tables (2 chairs each), 1 admissions table (3), 1 scoring table (2), 1 cookie table (2)'],
        ['Assign volunteers to sessions', 5, 'Meet coords', ''],
        ['Print scorecards, lineups, judge cheat sheets', 2, 'Meet coords', '']
      ] },
    nationals: { name: 'Nationals', signup: true,
      questions: ['legalName', 'dob', 'phone', 'genderFlight', 'ucgName', 'studentStatus', 'genderUcg', 'compete', 'ucgCategory', 'comments'],
      tasks: [
        ['Open signups and schedule reminder bumps', 95, 'Meet coords', ''],
        ['Talk to coaches about Nationals', 92, 'Meet coords', ''],
        ['Treasurers plan how flights get paid', 82, 'Treasurers', ''],
        ['Weekly push for UCG memberships', 70, 'Meet coords', 'Send membership to cart instead of paying yourself'],
        ['Reach out to travel agent about flights', 64, 'Meet coords', ''],
        ['Organize purchasing of flights', 64, 'Treasurers', ''],
        ['Update registration on the UCG website', 64, 'Meet coords', ''],
        ['Add competitors to a dedicated Slack channel', 64, 'Meet coords', ''],
        ['Book hotel rooms', 63, 'Meet coords', '']
      ] },
    volunteer: { name: 'Hosted event (volunteers only)', signup: true,
      questions: ['volunteer', 'volunteerSessions', 'volunteerJobs', 'comments'],
      tasks: [
        ['Open volunteer signups and announce on Slack', 28, 'Meet coords', ''],
        ['Poke people who haven’t responded', 14, 'Meet coords', ''],
        ['Confirm setup with DAPER and request tables', 7, 'Meet coords', ''],
        ['Assign volunteers to jobs', 5, 'Meet coords', ''],
        ['Volunteer training / briefing', 2, 'Meet coords', '']
      ] },
    mock: { name: 'Mock meet (no signup)', signup: false,
      questions: [],
      tasks: [
        ['Talk to the other team', 38, 'Meet coords', ''],
        ['Announce to team', 38, 'Exec', ''],
        ['Register in DoSportsEasy', 17, 'Meet coords', ''],
        ['Permission from DAPER', 17, 'Meet coords', '']
      ] }
  };
  var TEMPLATE_ORDER = ['away', 'home', 'regionals', 'nationals', 'volunteer', 'mock'];

  function templateQuestions(tpl) {
    return (tpl.questions || []).map(function (k) { return copy(Q[k]); });
  }

  // ---------- Seed: the 2026–27 season ----------
  // Deadlines are placeholders based on last year's timing; coordinators confirm them.
  var SEED_MEETS = [
    { name: 'WAG Mock Meet with Jurassic', type: 'mock', start: '2026-12-08', time: '6–9pm', location: 'Dupont Gym, MIT', disciplines: ['WAG'], status: 'none' },
    { name: 'MAG Mock Meet with Jurassic', type: 'mock', start: '2026-12-09', time: '6–9pm', location: 'Dupont Gym, MIT', disciplines: ['MAG'], status: 'none' },
    { name: 'Alumni Meet', type: 'home', start: '2027-02-06', time: '11am–4pm, then dinner', location: 'Dupont Gym, MIT', disciplines: ['WAG', 'MAG'], status: 'open', deadline: '2027-01-30',
      intro: 'A very chill meet with current team members and alumni. To keep things moving for our alumni visitors, only 5 athletes per event per team will compete.' },
    { name: 'All American Challenge', type: 'away', start: '2027-02-13', location: 'Mohegan Sun, CT', disciplines: ['WAG'], status: 'open', deadline: '2027-01-23',
      intro: 'WAG only.' },
    { name: "Rhett's Bowl", type: 'away', start: '2027-02-21', location: 'A2 Gym & Cheer, Salem, NH', disciplines: ['WAG'], status: 'open', deadline: '2027-01-31',
      intro: "Boston University's annual meet. WAG Platinum and Diamond only — anybody can compete any event, regardless of gender identity. The team covers registration and transportation." },
    { name: 'Chalk It Up for Varsity', type: 'away', start: '2027-02-21', location: 'Northboro, MA', disciplines: ['WAG'], status: 'open', deadline: '2027-01-31',
      intro: 'WAG only, all levels.' },
    { name: 'Groovy UV', type: 'away', start: '2027-02-27', location: 'Green Mountain Training Center, VT', disciplines: ['WAG', 'MAG'], status: 'draft', deadline: '2027-02-06' },
    { name: 'UCG Northeast Regionals', type: 'regionals', start: '2027-03-13', end: '2027-03-14', time: 'All day', location: 'Dupont Gym, MIT', disciplines: ['WAG', 'MAG'], status: 'open', deadline: '2027-02-20',
      intro: "MIT is hosting! Everyone on the team fills this out, whether or not you compete — we need all hands to volunteer. If enough people sign up we can give people sessions off, so tell us every time you're free. Jobs include timing routines for judges, recording scores, checking in teams and selling tickets." },
    { name: 'UCG Nationals', type: 'nationals', start: '2027-03-31', end: '2027-04-03', time: 'All day', location: 'Portland, OR', disciplines: ['WAG', 'MAG', 'T&T'], status: 'open', deadline: '2027-01-20', lateDeadline: '2027-02-05',
      intro: 'Plan to travel the day before and come home the day after, and be free all day on both travel days. The team books flights and the hotel and covers about one meal a day. Cost, discounts and the late fee will be confirmed by the treasurers. If cost is a burden, talk to the treasurers.' },
    { name: 'Masters Individual Cup (age 30+)', type: 'volunteer', start: '2027-05-02', time: 'All day', location: 'Dupont Gym, MIT', disciplines: [], status: 'draft', deadline: '2027-04-18',
      intro: 'MIT hosts this meet for gymnasts 30 and over. We need team volunteers to run it.' }
  ];
  var SEED_SEASON_TASKS = [
    ['Share this signup site with the team', '2026-12-15', 'Meet coords', ''],
    ['Schedule signup reminders', '2026-12-15', 'Meet coords', ''],
    ['Create Engage tickets to pay for uniforms', '2026-12-01', 'Treasurers', 'Pay before receiving uniform'],
    ['Message team to register for UCG accounts, bump weekly', '2027-01-08', 'Meet coords', 'Send membership to cart instead of paying yourself'],
    ['Put meet calendar in gym with QR codes to the signup site', '2027-01-15', 'Meet coords', '']
  ];
  var SEED_ROLES = [
    { role: 'coord', name: 'Julia', email: '' },
    { role: 'coord', name: 'Bella', email: '' },
    { role: 'coord', name: 'Thomas', email: '' }
  ];
  var SEED_SETTINGS = {
    points: 'Every athlete who competes earns 20 gymnastics points (the same as 10 practices). Registered athletes who don’t show up lose 10 points unless excused. Lots of points lowers your Nationals cost.',
    contact: 'Questions? Message the meet coordinators on Slack.'
  };

  // ---------- Small helpers ----------
  function uid(prefix) { return prefix + '_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); }
  function lc(s) { return String(s || '').trim().toLowerCase(); }
  function nowIso() { return new Date().toISOString(); }
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function addDays(dateStr, n) {
    var p = String(dateStr).split('-');
    var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function taskDue(task, meet) {
    if (task.due) return task.due;
    if (meet && meet.start && task.daysBefore !== '' && task.daysBefore != null) return addDays(meet.start, -Number(task.daysBefore));
    return '';
  }

  function buildMeet(input) {
    var tpl = TEMPLATES[input.type] || TEMPLATES.away;
    return {
      id: input.id || uid('m'),
      name: input.name || 'New meet',
      type: input.type || 'away',
      start: input.start || '',
      end: input.end || '',
      time: input.time || '',
      location: input.location || '',
      disciplines: input.disciplines || ['WAG', 'MAG'],
      status: input.status || (tpl.signup ? 'draft' : 'none'),
      deadline: input.deadline || '',
      lateDeadline: input.lateDeadline || '',
      intro: input.intro || '',
      questions: input.questions || templateQuestions(tpl),
      archived: false,
      updatedAt: nowIso()
    };
  }
  function buildTasks(meetId, tplTasks) {
    return (tplTasks || []).map(function (t, i) {
      return { id: uid('t'), meetId: meetId, title: t[0], daysBefore: t[1], due: '', owner: t[2], status: 'todo', note: t[3] || '', sort: i };
    });
  }

  // Is this meet taking signups right now?
  function signupState(meet, today) {
    today = today || todayStr();
    if (!meet || meet.status === 'none') return 'none';
    if (meet.status === 'draft') return 'soon';
    if (meet.status === 'closed') return 'closed';
    if (meet.deadline && today > meet.deadline) {
      if (meet.lateDeadline && today <= meet.lateDeadline) return 'late';
      return 'closed';
    }
    return 'open';
  }

  function isVisible(q, answers) {
    if (!q.showIf) return true;
    var v = answers ? answers[q.showIf.q] : undefined;
    return q.showIf.in.indexOf(v) >= 0;
  }

  function stripPrivate(meet, answers) {
    var out = {};
    (meet.questions || []).forEach(function (q) {
      if (!q.private && answers && answers[q.id] !== undefined) out[q.id] = answers[q.id];
    });
    return out;
  }

  // ---------- Handlers ----------
  // db: { all(table), put(table, row), del(table, id) }   rows always have an id
  // user: { email, name, isCoord }
  function api(db, user) {
    function requireCoord() { if (!user.isCoord) throw new Error('Only meet coordinators can do that.'); }
    function requireUser() { if (!user || !user.email) throw new Error('Please sign in first.'); }
    function meetById(id) {
      var m = db.all('meets').filter(function (x) { return x.id === id; })[0];
      if (!m) throw new Error('That meet no longer exists.');
      return m;
    }
    function settings() {
      var s = {};
      db.all('settings').forEach(function (r) { s[r.id] = r.value; });
      return s;
    }

    var handlers = {
      bootstrap: function () {
        requireUser();
        var meets = db.all('meets').filter(function (m) { return !m.archived; });
        meets.sort(function (a, b) { return (a.start || '9999').localeCompare(b.start || '9999'); });
        var signups = db.all('signups');
        var counts = {}, mine = {};
        signups.forEach(function (s) {
          counts[s.meetId] = (counts[s.meetId] || 0) + 1;
          if (lc(s.email) === lc(user.email)) mine[s.meetId] = true;
        });
        var roles = db.all('roles').map(function (r) {
          return user.isCoord ? r : { id: r.id, role: r.role, name: r.name };
        });
        return { me: user, meets: meets, counts: counts, mine: mine, roles: roles, settings: settings(), today: todayStr() };
      },

      roster: function (a) {
        requireUser();
        var meet = meetById(a.meetId);
        var rows = db.all('signups').filter(function (s) { return s.meetId === meet.id; });
        rows.sort(function (x, y) { return String(x.createdAt).localeCompare(String(y.createdAt)); });
        return {
          meet: meet,
          signups: rows.map(function (s, i) {
            var isMine = lc(s.email) === lc(user.email);
            if (user.isCoord || isMine) return { id: s.id, name: s.name, email: s.email, answers: s.answers, createdAt: s.createdAt, updatedAt: s.updatedAt, mine: isMine };
            return { id: 'r' + i, name: s.name, answers: stripPrivate(meet, s.answers), createdAt: s.createdAt, mine: false };
          })
        };
      },

      mySignup: function (a) {
        requireUser();
        var id = a.meetId + '|' + lc(user.email);
        return db.all('signups').filter(function (s) { return s.id === id; })[0] || null;
      },

      saveSignup: function (a) {
        requireUser();
        var meet = meetById(a.meetId);
        var st = signupState(meet);
        if (!user.isCoord && st !== 'open' && st !== 'late') throw new Error(st === 'soon' ? 'Signups for this meet aren’t open yet.' : 'Signups for this meet are closed. Message a meet coordinator.');
        var name = String(a.name || '').trim();
        if (!name) throw new Error('Please enter your name.');
        var answers = {};
        (meet.questions || []).forEach(function (q) {
          if (a.answers && a.answers[q.id] !== undefined && isVisible(q, a.answers)) answers[q.id] = a.answers[q.id];
        });
        var id = meet.id + '|' + lc(user.email);
        var prev = db.all('signups').filter(function (s) { return s.id === id; })[0];
        var row = { id: id, meetId: meet.id, email: lc(user.email), name: name, answers: answers,
          createdAt: prev ? prev.createdAt : nowIso(), updatedAt: nowIso(), late: prev ? prev.late : st === 'late' };
        db.put('signups', row);
        return row;
      },

      withdraw: function (a) {
        requireUser();
        var st = signupState(meetById(a.meetId));
        if (!user.isCoord && st !== 'open' && st !== 'late') throw new Error('Signups are closed, so message a meet coordinator to be taken off.');
        var id = a.meetId + '|' + lc(user.email);
        db.del('signups', id);
        return true;
      },

      // ----- coordinator only -----
      // Add someone, or change anyone's entry (any time, even after signups close).
      coordSaveSignup: function (a) {
        requireCoord();
        var meet = meetById(a.meetId);
        var name = String(a.name || '').trim();
        if (!name) throw new Error('Please enter their name.');
        var all = db.all('signups');
        var prev = a.id ? all.filter(function (s) { return s.id === a.id; })[0] : null;
        var email = prev ? prev.email : lc(a.email);
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Please enter their Google email, so the entry is theirs when they sign in.');
        if (!prev) {
          prev = all.filter(function (s) { return s.meetId === meet.id && lc(s.email) === email; })[0];
          if (prev) throw new Error(prev.name + ' is already signed up for this meet. Use Edit on their row instead.');
        }
        var answers = {};
        (meet.questions || []).forEach(function (q) {
          if (a.answers && a.answers[q.id] !== undefined && isVisible(q, a.answers)) answers[q.id] = a.answers[q.id];
        });
        var row = { id: prev ? prev.id : meet.id + '|' + email, meetId: meet.id, email: email, name: name, answers: answers,
          createdAt: prev ? prev.createdAt : nowIso(), updatedAt: nowIso(), late: prev ? !!prev.late : signupState(meet) === 'late' };
        db.put('signups', row);
        return row;
      },

      coordWithdraw: function (a) {
        requireCoord();
        db.del('signups', a.id);
        return true;
      },

      coordGetSignup: function (a) {
        requireCoord();
        return db.all('signups').filter(function (s) { return s.id === a.id; })[0] || null;
      },

      saveMeet: function (a) {
        requireCoord();
        var m = a.meet || {};
        if (!m.id) {
          var meet = buildMeet(m);
          db.put('meets', meet);
          var tpl = TEMPLATES[meet.type] || TEMPLATES.away;
          var tplRow = db.all('templates').filter(function (t) { return t.id === meet.type; })[0];
          if (tplRow && tplRow.questions && !m.questions) { meet.questions = copy(tplRow.questions); db.put('meets', meet); }
          buildTasks(meet.id, tplRow && tplRow.tasks ? tplRow.tasks : tpl.tasks).forEach(function (t) { db.put('tasks', t); });
          return meet;
        }
        var prev = meetById(m.id);
        var next = {};
        Object.keys(prev).forEach(function (k) { next[k] = prev[k]; });
        ['name', 'type', 'start', 'end', 'time', 'location', 'disciplines', 'status', 'deadline', 'lateDeadline', 'intro', 'questions', 'levels'].forEach(function (k) {
          if (m[k] !== undefined) next[k] = m[k];
        });
        next.updatedAt = nowIso();
        db.put('meets', next);
        return next;
      },

      archiveMeet: function (a) {
        requireCoord();
        var m = meetById(a.meetId);
        m.archived = true;
        m.updatedAt = nowIso();
        db.put('meets', m);
        return true;
      },

      tasks: function (a) {
        requireCoord();
        var list = db.all('tasks').filter(function (t) { return t.meetId === a.meetId; });
        list.sort(function (x, y) { return (x.sort || 0) - (y.sort || 0); });
        return list;
      },

      allTasks: function () {
        requireCoord();
        return db.all('tasks');
      },

      saveTask: function (a) {
        requireCoord();
        var t = a.task;
        if (!t.id) {
          t.id = uid('t');
          var same = db.all('tasks').filter(function (x) { return x.meetId === t.meetId; });
          t.sort = same.length ? Math.max.apply(null, same.map(function (x) { return x.sort || 0; })) + 1 : 0;
          t.status = t.status || 'todo';
        }
        db.put('tasks', t);
        return t;
      },

      deleteTask: function (a) {
        requireCoord();
        db.del('tasks', a.taskId);
        return true;
      },

      saveRoles: function (a) {
        requireCoord();
        var keep = {};
        (a.roles || []).forEach(function (r) {
          if (!r.id) r.id = uid('r');
          keep[r.id] = true;
          db.put('roles', { id: r.id, role: r.role, name: String(r.name || '').trim(), email: lc(r.email) });
        });
        db.all('roles').forEach(function (r) { if (!keep[r.id]) db.del('roles', r.id); });
        return db.all('roles');
      },

      templates: function () {
        requireCoord();
        var rows = db.all('templates');
        return TEMPLATE_ORDER.map(function (id) {
          var base = TEMPLATES[id];
          var row = rows.filter(function (r) { return r.id === id; })[0];
          return { id: id, name: base.name, signup: base.signup,
            questions: row && row.questions ? row.questions : templateQuestions(base),
            tasks: row && row.tasks ? row.tasks : base.tasks };
        });
      },

      saveTemplate: function (a) {
        requireCoord();
        var cur = handlers.templates().filter(function (t) { return t.id === a.id; })[0];
        if (!cur) throw new Error('Unknown template.');
        var row = { id: a.id, questions: a.questions || cur.questions, tasks: a.tasks || cur.tasks };
        db.put('templates', row);
        return row;
      },

      saveSettings: function (a) {
        requireCoord();
        Object.keys(a.settings || {}).forEach(function (k) { db.put('settings', { id: k, value: a.settings[k] }); });
        return settings();
      }
    };
    return handlers;
  }

  // Fill an empty database with this season's meets, checklists and roles.
  function seed(db) {
    if (db.all('meets').length) return false;
    SEED_MEETS.forEach(function (m) {
      var meet = buildMeet(m);
      db.put('meets', meet);
      buildTasks(meet.id, (TEMPLATES[meet.type] || TEMPLATES.away).tasks).forEach(function (t) { db.put('tasks', t); });
    });
    SEED_SEASON_TASKS.forEach(function (t, i) {
      db.put('tasks', { id: uid('t'), meetId: 'season', title: t[0], daysBefore: '', due: t[1], owner: t[2], status: 'todo', note: t[3], sort: i });
    });
    SEED_ROLES.forEach(function (r) { db.put('roles', { id: uid('r'), role: r.role, name: r.name, email: r.email }); });
    Object.keys(SEED_SETTINGS).forEach(function (k) { db.put('settings', { id: k, value: SEED_SETTINGS[k] }); });
    return true;
  }

  // Coordinator check, shared by both backends.
  function isCoordinator(db, email, extraEmails) {
    var e = lc(email);
    if (!e) return false;
    if ((extraEmails || []).map(lc).indexOf(e) >= 0) return true;
    return db.all('roles').some(function (r) { return r.role === 'coord' && lc(r.email) === e; });
  }

  return {
    DISCIPLINES: DISCIPLINES, EVENTS: EVENTS, LEVELS: LEVELS, TT_EVENTS: TT_EVENTS, TT_LEVELS: TT_LEVELS, PRIORITY: PRIORITY, UCG_CATEGORIES: UCG_CATEGORIES,
    ROLE_LABELS: ROLE_LABELS, OWNER_GROUPS: OWNER_GROUPS, Q: Q, LIBRARY: LIBRARY, TEMPLATES: TEMPLATES, TEMPLATE_ORDER: TEMPLATE_ORDER,
    TABLES: ['meets', 'signups', 'tasks', 'roles', 'templates', 'settings'],
    api: api, seed: seed, isCoordinator: isCoordinator, signupState: signupState, isVisible: isVisible,
    taskDue: taskDue, levelsFor: levelsFor, setLevels: setLevels, addDays: addDays, todayStr: todayStr, copy: copy, uid: uid, lc: lc
  };
})();
