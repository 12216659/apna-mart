// The server sleeps when idle and answers its first request with an error. It is woken with a harmless
// request, so the real one (an order, a login) is sent exactly once.
import { createWaker } from '../services/serverWake';

function setup({ answers = [], offline = false } = {}) {
  let time = 0;
  const ping = jest.fn(async () => {
    const next = answers.length > 1 ? answers.shift() : answers[0];
    if (next instanceof Error) throw next;
    return next;
  });
  const waker = createWaker({ ping, isOffline: () => offline, now: () => time, sleep: async (ms) => void (time += ms) });
  return { ping, waker, wait: (ms) => (time += ms) };
}
const failed = () => new TypeError('Load failed');

it('keeps asking until the server answers', async () => {
  const { ping, waker } = setup({ answers: [502, failed(), 503, 404] });
  await waker.ready();
  expect(ping).toHaveBeenCalledTimes(4);
});

it('asks once for several requests at the same time', async () => {
  const { ping, waker } = setup({ answers: [404] });
  await Promise.all([waker.ready(), waker.ready(), waker.ready()]);
  expect(ping).toHaveBeenCalledTimes(1);
});

it('does not ask again while the server is in use, but does after a long pause', async () => {
  const { ping, waker, wait } = setup({ answers: [404] });
  await waker.ready();
  wait(9 * 60_000);
  waker.answered();
  wait(9 * 60_000);
  await waker.ready();
  expect(ping).toHaveBeenCalledTimes(1);
  wait(60_001);
  await waker.ready();
  expect(ping).toHaveBeenCalledTimes(2);
});

it('gives up after about a minute, so the real request can report the problem', async () => {
  const { ping, waker } = setup({ answers: [502] });
  await waker.ready();
  expect(ping.mock.calls.length).toBeGreaterThan(5);
  expect(ping.mock.calls.length).toBeLessThan(40);
});

it('does not keep anyone waiting without internet', async () => {
  const { ping, waker } = setup({ answers: [failed()], offline: true });
  await waker.ready();
  expect(ping).not.toHaveBeenCalled();
});

describe('apiClient on a live build', () => {
  const load = () => {
    let api;
    jest.isolateModules(() => {
      jest.doMock('../config/env', () => ({ __esModule: true, default: { isRelease: true, apiUrl: 'https://api.live.example/api/v1' } }));
      api = require('../services/apiClient').default;
    });
    return api;
  };
  const reply = (status, body) => ({ ok: status < 400, status, text: async () => JSON.stringify(body) });

  it('sends an order once, after the sleeping server has woken up', async () => {
    let awake = false;
    global.fetch = jest.fn(async (url, init) => {
      if (init.method === 'POST') return awake ? reply(200, { data: 'placed' }) : reply(502, null);
      if (awake) return reply(404, {});
      awake = true;
      return reply(502, null);
    });
    await expect(load().post('/orders', {}, { auth: false })).resolves.toEqual({ data: 'placed' });
    expect(fetch.mock.calls.filter(([, init]) => init.method === 'POST')).toHaveLength(1);
  });
});
