const http = require('http');

jest.mock('pg');
const { Pool } = require('pg');
const { createPool, createHandler, start } = require('./index');

function fakeRes() {
  return { statusCode: 200, end: jest.fn() };
}

describe('createPool', () => {
  beforeEach(() => Pool.mockClear());

  test('uses the DB_* environment variables', () => {
    createPool({
      DB_HOST: 'db',
      DB_PORT: '5433',
      DB_USER: 'appuser',
      DB_PASSWORD: 'secret',
      DB_NAME: 'appdb',
    });
    expect(Pool).toHaveBeenCalledWith({
      host: 'db',
      port: '5433',
      user: 'appuser',
      password: 'secret',
      database: 'appdb',
    });
  });

  test('defaults the port to 5432', () => {
    createPool({ DB_HOST: 'db' });
    expect(Pool.mock.calls[0][0].port).toBe(5432);
  });
});

describe('createHandler', () => {
  test('inserts a visit and returns the count', async () => {
    const pool = {
      query: jest
        .fn()
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({ rows: [{ count: '5' }] }),
    };
    const res = fakeRes();

    await createHandler(pool)({}, res);

    expect(pool.query).toHaveBeenNthCalledWith(1, 'INSERT INTO visits DEFAULT VALUES');
    expect(pool.query).toHaveBeenNthCalledWith(2, 'SELECT count(*) FROM visits');
    expect(res.end).toHaveBeenCalledWith('Visits (v2): 5\n');
    expect(res.statusCode).toBe(200);
  });

  test('returns 500 and the error message when the database fails', async () => {
    const pool = { query: jest.fn().mockRejectedValue(new Error('db down')) };
    const res = fakeRes();

    await createHandler(pool)({}, res);

    expect(res.statusCode).toBe(500);
    expect(res.end).toHaveBeenCalledWith('db down\n');
  });
});

describe('start', () => {
  test('creates the table and serves requests', async () => {
    const pool = {
      query: jest
        .fn()
        .mockResolvedValueOnce({}) // CREATE TABLE
        .mockResolvedValueOnce({}) // INSERT
        .mockResolvedValueOnce({ rows: [{ count: '1' }] }), // SELECT
    };

    const server = start(pool, 0);
    await new Promise((resolve) => server.once('listening', resolve));

    expect(pool.query.mock.calls[0][0]).toMatch(/CREATE TABLE IF NOT EXISTS visits/);

    const body = await new Promise((resolve, reject) => {
      http
        .get({ port: server.address().port }, (res) => {
          let data = '';
          res.on('data', (chunk) => (data += chunk));
          res.on('end', () => resolve(data));
        })
        .on('error', reject);
    });

    expect(body).toBe('Visits (v2): 1\n');
    await new Promise((resolve) => server.close(resolve));
  });

  test('logs an error if creating the table fails', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const pool = { query: jest.fn().mockRejectedValue(new Error('no db')) };

    const server = start(pool, 0);
    await new Promise((resolve) => server.once('listening', resolve));
    await new Promise((resolve) => setImmediate(resolve));

    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
    await new Promise((resolve) => server.close(resolve));
  });
});
