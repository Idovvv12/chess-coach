// Daily training reminders (Android notifications). Rescheduled on every app start and after training,
// so the text stays personal and today's reminder is skipped once you have trained.
import { S, today, active, streak } from './store.js';
import { TAGS } from './coach.js';
const LN = () => window.Capacitor?.Plugins?.LocalNotifications;
export const canRemind = () => !!LN() && window.Capacitor.isNativePlatform();
export const askPermission = async () => (canRemind() ? (await LN().requestPermissions()).display === 'granted' : false);
export const hasPermission = async () => (canRemind() ? (await LN().checkPermissions()).display === 'granted' : false);

export function messages(weak, due, days) {
  const spot = weak[0] && TAGS[weak[0].tag], m = [
    ['Time to train', 'Ten quick puzzles and you are done for today.'],
    ['Your coach is waiting', `Ready for a game at your level? You are at ${S.P.level}.`],
  ];
  if (spot) m.unshift([`Today: ${spot.title.toLowerCase()}`, spot.habit]);
  if (due) m.splice(1, 0, ['Fix your own mistakes', `${due} position${due > 1 ? 's' : ''} from your games ${due > 1 ? 'are' : 'is'} ready to practice.`]);
  if (weak[1]) m.push([`Work on: ${TAGS[weak[1].tag].title.toLowerCase()}`, 'A few minutes today makes your next game easier.']);
  if (days > 1) m.unshift([`Keep your ${days}-day streak`, 'A short training session is enough.']);
  return m;
}
export async function schedule(weak) {
  if (!canRemind()) return;
  const ln = LN(), pending = await ln.getPending();
  if (pending.notifications.length) await ln.cancel({ notifications: pending.notifications.map(n => ({ id: n.id })) });
  if (!S.P.remind.on || !(await hasPermission())) return;
  await ln.createChannel({ id: 'daily', name: 'Daily training', importance: 4 });
  const [h, min] = S.P.remind.time.split(':').map(Number), due = S.mistakes.filter(p => !p.done && p.due <= Date.now()).length;
  const msgs = messages(weak, due, streak()), out = [];
  for (let i = 0; i < 60; i++) {
    const at = new Date(); at.setDate(at.getDate() + i); at.setHours(h, min, 0, 0);
    if (at <= new Date() || (i === 0 && active(today()))) continue;
    // a streak message is only true for the next reminder
    const pool = out.length && streak() > 1 ? msgs.slice(1) : msgs, [title, body] = pool[out.length % pool.length];
    out.push({ id: i + 1, title, body, channelId: 'daily', isExactNotification: false, schedule: { at, allowWhileIdle: true } });
  }
  await ln.schedule({ notifications: out });
}
export const onTap = f => LN()?.addListener?.('localNotificationActionPerformed', f);
