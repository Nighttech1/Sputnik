/**
 * Middleware для проверки пароля API
 */
function authMiddleware(req, res, next) {
  const apiPassword = process.env.API_PASSWORD;
  
  // Если пароль не установлен, пропускаем проверку
  if (!apiPassword || apiPassword.trim() === '') {
    return next();
  }
  
  const providedPassword = req.headers['x-api-password'];
  
  if (providedPassword === apiPassword) {
    next();
  } else {
    res.status(401).json({ 
      error: 'Неверный пароль API',
      message: 'Проверьте пароль в настройках Cortana' 
    });
  }
}

module.exports = authMiddleware;
