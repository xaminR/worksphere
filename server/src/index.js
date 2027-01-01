const http = require('http');
const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const app = require('./app');
const config = require('./config/env');
const db = require('./db');
const { seedIfEmpty } = require('./db/seed');
const { loadUserContext, canAccessProject } = require('./middleware/auth');

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: config.clientUrl,
    methods: ['GET', 'POST'],
    credentials: true,
  },
});

app.set('io', io);

io.use(async (socket, next) => {
  try {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('Authentication required'));
    const payload = jwt.verify(token, config.jwt.secret);
    const user = await loadUserContext(payload.sub);
    if (!user) return next(new Error('Invalid user'));
    socket.user = user;
    next();
  } catch (err) {
    next(new Error('Invalid token'));
  }
});

io.on('connection', (socket) => {
  socket.on('channel:join', async (channelId) => {
    const channel = await db.queryOne('SELECT * FROM chat_channels WHERE id = ?', [Number(channelId)]);
    if (!channel) return;
    if (socket.user.role_slug === 'client' && channel.channel_type === 'internal') return;
    if (!(await canAccessProject(socket.user, channel.project_id))) return;
    socket.join(`channel:${channel.id}`);
  });

  socket.on('channel:leave', (channelId) => {
    socket.leave(`channel:${channelId}`);
  });
});

async function start() {
  try {
    await db.initDatabase();
    await seedIfEmpty();
    server.listen(config.port, () => {
      console.log(`WorkSphere server running on http://localhost:${config.port} (MySQL: ${config.db.host}:${config.db.port}/${config.db.database})`);
    });
  } catch (err) {
    console.error('Failed to start server. Is XAMPP MySQL running?', err.message);
    process.exit(1);
  }
}

start();
