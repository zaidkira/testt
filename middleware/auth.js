const jwt = require('jsonwebtoken');

const auth = (roles = []) => {
    // roles param can be a single role string (e.g. 'admin') 
    // or an array of roles (e.g. ['admin', 'caissier'])
    if (typeof roles === 'string') {
        roles = [roles];
    }

    return (req, res, next) => {
        const authHeader = req.headers.authorization;
        const token = authHeader && authHeader.split(' ')[1];

        if (!token) {
            return res.status(401).json({ message: 'Access denied. No token provided.' });
        }

        try {
            const secret = process.env.JWT_SECRET || 'fallback_secret_change_me_in_prod';
            const decoded = jwt.verify(token, secret);
            req.user = decoded;

            // Check RBAC
            if (roles.length > 0 && !roles.includes(req.user.role)) {
                return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
            }

            next();
        } catch (err) {
            res.status(400).json({ message: 'Invalid token.' });
        }
    };
};

module.exports = auth;
