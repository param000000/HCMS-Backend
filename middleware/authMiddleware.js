import jwt from 'jsonwebtoken';
import User from '../models/User.js';

// Verify JWT token and attach user to request
export const authenticate = async (req, res, next) => {
    try {
        // Get token from header
        const authHeader = req.headers.authorization;

        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return res.status(401).json({
                success: false,
                message: 'No token provided. Please login to continue.'
            });
        }

        const token = authHeader.substring(7); // Remove 'Bearer ' prefix

        // Verify token
        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        // Bypass DB check for admin
        if (decoded.role === 'admin') {
            req.user = {
                userId: 'admin',
                email: process.env.ADMIN_EMAIL,
                role: 'admin',
                name: 'System Admin'
            };
            return next();
        }

        // Get user from token
        const user = await User.findById(decoded.userId);

        if (!user) {
            return res.status(401).json({
                success: false,
                message: 'User not found. Token is invalid.'
            });
        }

        // Attach user to request
        req.user = {
            userId: user._id.toString(),
            email: user.email,
            role: user.role,
            name: user.name
        };

        next();
    } catch (error) {
        if (error.name === 'JsonWebTokenError') {
            return res.status(401).json({
                success: false,
                message: 'Invalid token. Please login again.'
            });
        }
        if (error.name === 'TokenExpiredError') {
            return res.status(401).json({
                success: false,
                message: 'Token expired. Please login again.'
            });
        }

        console.error('Authentication error:', error);
        return res.status(500).json({
            success: false,
            message: 'Authentication failed'
        });
    }
};

// Require admin role
export const requireAdmin = (req, res, next) => {
    if (req.user.role !== 'admin') {
        return res.status(403).json({
            success: false,
            message: 'Access denied. Admin privileges required.'
        });
    }
    next();
};

// Require student role
export const requireStudent = (req, res, next) => {
    if (req.user.role !== 'student') {
        return res.status(403).json({
            success: false,
            message: 'Access denied. Student privileges required.'
        });
    }
    next();
};

// Require warden role
export const requireWarden = (req, res, next) => {
    if (req.user.role !== 'warden') {
        return res.status(403).json({
            success: false,
            message: 'Access denied. Warden privileges required.'
        });
    }
    next();
};

// Require admin or warden role (staff)
export const requireAdminOrWarden = (req, res, next) => {
    if (req.user.role !== 'admin' && req.user.role !== 'warden') {
        return res.status(403).json({
            success: false,
            message: 'Access denied. Staff privileges required.'
        });
    }
    next();
};
