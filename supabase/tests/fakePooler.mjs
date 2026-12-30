// A tiny Postgres stand-in for connection tests. Like Supabase's transaction pooler it serves one exchange at a
// time per connection. Bytes that arrive before the last exchange was answered count as `early`: there the
// pooler may already have given the database session to someone else, and the answer gets lost.
import { createServer } from 'node:net';

const message = (type, body = Buffer.alloc(0)) => {
  const head = Buffer.alloc(5);
  head.write(type);
  head.writeInt32BE(body.length + 4, 1);
  return Buffer.concat([head, body]);
};
const text = (s) => Buffer.from(`${s}\0`);
const int16 = (n) => Buffer.from([n >> 8, n & 255]);
const int32 = (n) => Buffer.from([n >> 24, n >> 16, n >> 8, n].map((x) => x & 255));

/** Every query answers one row: { answer: <its own SQL> }. `stuck` stops all answers; `loses` drops early bytes. */
export async function fakePooler({ delay = 15, loses = false } = {}) {
  const state = { early: 0, queries: [], stuck: false, sockets: new Set() };
  const server = createServer((socket) => {
    state.sockets.add(socket);
    socket.on('close', () => state.sockets.delete(socket));
    socket.on('error', () => {});
    let started = false;
    let answering = false;
    let open = 'I'; // in a transaction: 'T'
    let sql = '';
    let params = 0;
    let input = Buffer.alloc(0);
    const column = Buffer.concat([int16(1), text('answer'), int32(0), int16(0), int32(25), int16(-1), int32(-1), int16(0)]);
    const row = () => Buffer.concat([int16(1), int32(Buffer.byteLength(sql)), Buffer.from(sql)]);
    const finish = (before) => {
      answering = true;
      state.queries.push(sql);
      if (/^begin/i.test(sql)) open = 'T';
      if (/^(commit|rollback)/i.test(sql)) open = 'I';
      const done = /^(begin|commit|rollback)/i.test(sql) ? [message('C', text(sql.trim().toUpperCase()))] : [...before, message('D', row()), message('C', text('SELECT 1'))];
      setTimeout(() => {
        if (state.stuck) return;
        answering = false;
        socket.write(Buffer.concat([...done, message('Z', Buffer.from(open))]));
        read();
      }, delay);
    };
    const read = () => {
      for (;;) {
        if (answering) {
          if (!input.length) return;
          state.early += 1;
          if (loses) input = Buffer.alloc(0); // the session went to someone else
          return; // otherwise it waits its turn, as in Postgres itself
        }
        const skip = started ? 1 : 0; // the first message has no type letter
        if (input.length < skip + 4) return;
        const size = skip + input.readInt32BE(skip);
        if (input.length < size) return;
        const type = started ? String.fromCharCode(input[0]) : 'start';
        const body = input.subarray(skip + 4, size);
        input = input.subarray(size);
        if (type === 'start') {
          started = true;
          socket.write(Buffer.concat([message('R', int32(0)), message('Z', Buffer.from('I'))]));
        } else if (type === 'P') {
          const end = body.indexOf(0, body.indexOf(0) + 1);
          sql = body.subarray(body.indexOf(0) + 1, end).toString();
          params = new Set(sql.match(/\$\d+/g)).size;
          if (!state.stuck) socket.write(message('1'));
        } else if (type === 'D') {
          if (!state.stuck) socket.write(Buffer.concat([message('t', Buffer.concat([int16(params), ...Array(params).fill(int32(25))])), message('T', column)]));
        } else if (type === 'B') {
          if (!state.stuck) socket.write(message('2'));
        } else if (type === 'S') finish([]);
        else if (type === 'Q') {
          sql = body.subarray(0, -1).toString();
          finish([message('T', column)]);
        } else if (type === 'X') socket.end();
      }
    };
    socket.on('data', (bytes) => {
      input = Buffer.concat([input, bytes]);
      read();
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    state,
    url: `postgres://user:pass@127.0.0.1:${server.address().port}/test`,
    close: () => {
      for (const s of state.sockets) s.destroy();
      return new Promise((resolve) => server.close(resolve));
    },
  };
}
