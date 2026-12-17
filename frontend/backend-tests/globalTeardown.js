module.exports = async () => {
  global.__API_SERVER__.removeAllListeners('exit');
  global.__API_SERVER__.kill();
};
