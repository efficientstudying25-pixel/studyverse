import { ls } from './util.js';

export const STYLES = [
  ['random', 'Surprise me (random)'], ['sweet', 'Sweet & supportive'], ['bestie', 'Best friend'], ['coach', 'Strict coach'],
  ['boss', 'Bold boss energy'], ['competitive', 'Competitive challenge'], ['calm', 'Calm & peaceful'], ['funny', 'Funny & playful'],
  ['deep', 'Deep & emotional'], ['academic', 'Academic & career'], ['confidence', 'Confidence builder'],
];
const REAL = STYLES.map((s) => s[0]).filter((s) => s !== 'random');

// Hourly / dashboard quotes, per personality
const QUOTES = {
  sweet: ['You are doing better than you think. Keep going, gently.', 'Every minute you study is a gift to your future self.', 'I believe in you, truly. One page at a time.', 'Be proud of showing up today. That is the hardest part.', 'You are allowed to be a work in progress and proud at the same time.', 'Little by little, you are becoming who you want to be.', 'Your effort matters, even on the quiet days.', 'Take a breath. You have got this, sweet soul.', 'Learning is a kindness you do for yourself.', 'Look how far you have come already!'],
  bestie: ['Okay bestie, phone down, brain on. We are doing this together.', 'Future you is literally sitting there saying "thank you so much".', 'You said you would study today. Let us make you right.', 'Main character energy = finishing what you started. Go!', 'Study now, gossip later. I will be here, promise.', 'You are smarter than that little voice saying you cannot.', 'One more chapter, then a snack. Deal?', 'I am so proud of you for opening this app. Now let us cook.', 'Your goals called. They said keep going.', 'We are not procrastinating today. We are thriving.'],
  coach: ['Discipline beats motivation. Sit down. Begin.', 'No excuses. Clock in and do the work.', 'Comfort is the enemy of progress. Push.', 'You do not rise to your goals, you fall to your habits. Build good ones.', 'Focus for the next 25 minutes. Nothing else exists.', 'Champions train on the days they do not feel like it.', 'Stop planning. Start doing.', 'Sweat the small stuff: every minute counts.', 'Hard work now, freedom later. Move.', 'Consistency is the whole game. Show up again.'],
  boss: ['Run your day or it will run you. Study like you own the place.', 'CEOs of their own future do the reading. Be one.', 'Your calendar is your strategy. Protect your study time.', 'Big goals need bigger discipline. Stand up and take it.', 'You are not tired, you are in training for the top.', 'Build the empire one focused hour at a time.', 'Winners schedule focus. Losers wait for mood.', 'You were not made for average. Execute.', 'Boss moves only: deep work, no distractions.', 'Today you invest, tomorrow you collect.'],
  competitive: ['Someone out there is studying right now. Are you going to let them win?', 'The leaderboard does not care about excuses. Climb it.', 'Beat yesterday you. That is the only rival that matters.', 'Every focused minute is a point. Score big today.', 'Rank up: one more session could change your position.', 'Think of your streak as a trophy. Do not let it drop.', 'Winners are made in the hours nobody is watching.', 'Challenge accepted: beat your personal best today.', 'Hungry beats talented when talented sleeps in.', 'The top spot is earned in minutes. Start the clock.'],
  calm: ['Breathe in. Breathe out. Begin with a single page.', 'There is no rush. Steady focus wins.', 'Let thoughts pass like clouds and return to your work.', 'Progress is quiet. Trust the slow path.', 'Soften your shoulders. Relax your jaw. Now, learn.', 'One calm hour is worth five frantic ones.', 'You are exactly where you need to be.', 'Peace is a study skill. Practice it.', 'Settle in. The work will meet you there.', 'Slow and steady, like a river carving stone.'],
  funny: ['Your couch has been replaced by a study chair. Please do not tell the couch.', 'Plot twist: you actually study today.', 'Brain, please load. 37% done, still buffering...', 'Studying is just adult wizard training. Cast "Focus"!', 'Snack break is a reward, not a hobby. Do the page first.', 'Your phone is not that interesting. It is a brick with ads.', 'Be the person your 3am panic wishes you had been.', 'I put the "fun" in "fundamentals". Sort of.', 'Every expert was once a beginner who refused to Netflix.', 'Coffee: loaded. Notes: open. Chaos: pending.'],
  deep: ['One day you will be grateful you did not give up on yourself.', 'The version of you that you dream of is built in these quiet hours.', 'Hard seasons end. What you learn in them stays forever.', 'You are not just studying. You are choosing who you will become.', 'Behind every dream is a person who kept showing up.', 'Your struggle today is the story you will be proud of tomorrow.', 'Time is the only thing you cannot get back, so spend it on what matters.', 'Believe in the person you are becoming.', 'Courage is studying when no one is watching.', 'The pages you turn today open doors you cannot yet see.'],
  academic: ['Mastery is built from deliberate practice. Focus on one concept at a time.', 'Active recall beats rereading. Test yourself.', 'Your degree is built from hours like this one. Make it count.', 'Careers are made by those who keep learning. Keep going.', 'Space your study sessions. Your memory will thank you.', 'Teach it to yourself aloud: if you can explain it, you know it.', 'Quality of focus matters more than quantity of hours.', 'Every exam is a chance to demonstrate what you have built.', 'Skills compound. So does knowledge. Invest daily.', 'Great professionals are great students first.'],
  confidence: ['You are capable of far more than you realise.', 'You belong in the room you are working towards.', 'Doubt is normal. Doing it anyway is power.', 'You have solved hard things before. This is next.', 'Your potential is not a guess. Your effort is proving it.', 'You do not need to be perfect, only consistent and brave.', 'Trust your preparation. Trust yourself.', 'Say it with me: I can learn anything I commit to.', 'Confidence is built the same way knowledge is: by practice.', 'You are the proof that hard work works.'],
};

// Style-flavoured milestone lines (used for any milestone)
const MILESTONE_FLAVOUR = {
  sweet: ['So proud of you!', 'Look at you go, sweetheart.', 'You are glowing with progress.', 'Take a moment to smile. You earned it.'],
  bestie: ['Okay you are literally iconic.', 'I knew you could do it, bestie!', 'Slay, student. Slay.', 'Honestly obsessed with your focus.'],
  coach: ['That is the standard. Maintain it.', 'Good. Now do it again.', 'Earned, not given.', 'Do not slow down now.'],
  boss: ['Boss move. Respect.', 'That is how empires start.', 'Executed like a pro.', 'Own it.'],
  competitive: ['Points on the board!', 'The leaderboard felt that.', 'Rivals, take note.', 'Keep the lead.'],
  calm: ['Beautifully steady.', 'A peaceful victory.', 'Breathe it in. Well done.', 'Calm focus, real results.'],
  funny: ['My brain is clapping. Both cells.', 'Achievement unlocked: Not Scrolling.', 'You are suspiciously productive.', 'Is this... discipline? Gross. Love it.'],
  deep: ['This is who you are becoming.', 'Remember this feeling.', 'Quiet, powerful progress.', 'Your future is listening.'],
  academic: ['Strong work ethic.', 'Another step towards mastery.', 'Impressive scholarly stamina.', 'Knowledge compounds.'],
  confidence: ['You did that. Own it.', 'Proof that you can.', 'Add this to your evidence pile.', 'Capable, always.'],
};

export const MILESTONES = {
  m10: ['10 minutes in. The hardest part, starting, is done!', 'Look at you showing up for your future!'],
  m25: ['25 minutes of pure focus. A full Pomodoro!', 'You didn\'t wait for motivation. You created it.'],
  m30: ['Half an hour of deep work. Beautiful.', 'Thirty minutes down. Not everyone is this disciplined. Keep going!'],
  h1: ['One hour of focus. That\'s a promise you kept to yourself.', 'An hour of effort. You are becoming the person you once dreamed of being.'],
  h2: ['Two hours today! Your future self is going to thank you.', 'Two hours deep. This is what dedication looks like.'],
  h3: ['Three hours of focus. You are building something special.', 'Three hours! That is serious commitment.'],
  h5: ['Five hours of study today. Incredible stamina. Remember to rest too.', 'Five hours. Truly exceptional discipline.'],
  h8: ['Eight hours of focus. A full working day of learning. Legendary. Please rest, hydrate and be kind to yourself.', 'Eight hours! You have earned a proper break.'],
  first_pomodoro: ['Your first completed Pomodoro! The start of a great habit.'],
  first_study_day: ['Your first study day is in the books. Every journey starts here!'],
  new_personal_best: ['New personal best! You just beat your own record.', 'A new record day. Another session completed. You\'re building something special.'],
  new_longest_streak: ['New longest streak! Consistency is your superpower.'],
  streak_continued: ['Streak extended! Small progress is still progress. Don\'t stop now.'],
  daily_goal_reached: ['Daily goal complete! You said you would, and you did.', 'Goal reached. You kept your word to yourself.'],
  session_done: ['Another session completed. You\'re building something special.', 'Session saved. Small progress is still progress.'],
};

export const REMINDERS = {
  hydration: ['Time for a sip of water. Your brain is 75% water!', 'Hydration check: drink a glass of water.', 'Quick water break keeps your focus sharp.', 'Your future self needs you hydrated. Grab some water.'],
  breakNow: ['You have been going a while. Stretch, breathe, look away from the screen for a minute.', 'Break reminder: stand up and move for 5 minutes.', 'Rest is part of studying. Take a short break.', 'Look at something 20 feet away for 20 seconds to rest your eyes.'],
  longStudy: ['You have studied a long time today. Be proud, and be gentle with yourself: rest soon.', 'Long session alert: take a proper break, eat something, and rest your eyes.', 'Your effort today is amazing. Remember sleep powers memory.'],
  focusDone: ['Focus session complete. Time for a break!', 'Great work! Break time.'],
  breakDone: ['Break over. Ready for the next focus session?', 'Refreshed? Let us go again.'],
};

const rand = (a) => a[Math.floor(Math.random() * a.length)];
const resolveStyle = (s) => (s && s !== 'random' && QUOTES[s] ? s : rand(REAL));

/** pick from list, avoiding recent repeats (remembered across reloads) */
function fresh(key, list) {
  const recent = ls.get('sv_recent_' + key, []);
  const pool = list.filter((x) => !recent.includes(x));
  const choice = rand(pool.length ? pool : list);
  ls.set('sv_recent_' + key, [...recent, choice].slice(-Math.max(1, Math.min(list.length - 1, 8))));
  return choice;
}

export const quote = (style) => fresh('quote', QUOTES[resolveStyle(style)]);
export function milestone(key, style) {
  const base = fresh('ms_' + key, MILESTONES[key] || MILESTONES.session_done);
  return `${base} ${rand(MILESTONE_FLAVOUR[resolveStyle(style)])}`;
}
export const reminder = (kind) => fresh('rem_' + kind, REMINDERS[kind]);
export const quoteCount = () => Object.values(QUOTES).reduce((n, a) => n + a.length, 0);
