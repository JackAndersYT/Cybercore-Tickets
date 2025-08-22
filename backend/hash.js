const bcrypt = require('bcryptjs');

async function hashPass() {
  const salt = await bcrypt.genSalt(10);
  const hash = await bcrypt.hash('72840572@Jack', salt); // tu contraseña deseada
  console.log(hash);
}

hashPass();
