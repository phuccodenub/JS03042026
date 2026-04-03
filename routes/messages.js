var express = require('express');
var router = express.Router();
let messageSchema = require('../schemas/messages');
let authHandler = require('../utils/authHandler');
let uploadUtil = require('../utils/upload');
let multer = require('multer');

// GET /api/v1/messages/:userID
// Lấy toàn bộ tin nhắn giữa user hiện tại và userID (cả 2 chiều)
router.get('/:userID', authHandler.checkLogin, async function (req, res, next) {
    try {
        let currentUserId = req.user._id;
        let targetUserId = req.params.userID;

        let messages = await messageSchema.find({
            $or: [
                { from: currentUserId, to: targetUserId },
                { from: targetUserId, to: currentUserId }
            ]
        })
            .populate({ path: 'from', select: 'username fullName avatarUrl' })
            .populate({ path: 'to', select: 'username fullName avatarUrl' })
            .sort({ createdAt: 1 });

        res.status(200).send(messages);
    } catch (error) {
        res.status(500).send({ message: error.message });
    }
});

// POST /api/v1/messages
// Gửi tin nhắn (text hoặc file) đến một user
router.post('/', authHandler.checkLogin, function (req, res, next) {
    uploadUtil.uploadImage.single('file')(req, res, async function (err) {
        if (err && !(err instanceof multer.MulterError) && !err.message.includes('dinh dang')) {
            return res.status(500).send({ message: err.message });
        }

        try {
            let currentUserId = req.user._id;
            let toUserId = req.body.to;

            if (!toUserId) {
                return res.status(400).send({ message: "Thiếu trường 'to' (userID người nhận)" });
            }

            let contentType;
            let contentText;

            if (req.file) {
                // Có file upload
                contentType = 'file';
                contentText = req.file.path.replace(/\\/g, '/');
            } else if (req.body.text) {
                // Tin nhắn văn bản
                contentType = 'text';
                contentText = req.body.text;
            } else {
                return res.status(400).send({ message: "Cần cung cấp 'text' hoặc file upload" });
            }

            let newMessage = new messageSchema({
                from: currentUserId,
                to: toUserId,
                messageContent: {
                    type: contentType,
                    text: contentText
                }
            });

            let saved = await newMessage.save();
            await saved.populate({ path: 'from', select: 'username fullName avatarUrl' });
            await saved.populate({ path: 'to', select: 'username fullName avatarUrl' });

            res.status(201).send(saved);
        } catch (error) {
            res.status(500).send({ message: error.message });
        }
    });
});

// GET /api/v1/messages
// Lấy tin nhắn cuối cùng của mỗi cuộc trò chuyện mà user hiện tại tham gia
router.get('/', authHandler.checkLogin, async function (req, res, next) {
    try {
        let currentUserId = req.user._id;

        // Lấy tất cả tin nhắn liên quan đến user hiện tại
        let messages = await messageSchema.find({
            $or: [
                { from: currentUserId },
                { to: currentUserId }
            ]
        })
            .populate({ path: 'from', select: 'username fullName avatarUrl' })
            .populate({ path: 'to', select: 'username fullName avatarUrl' })
            .sort({ createdAt: -1 });

        // Nhóm theo conversation (partner), chỉ lấy tin nhắn mới nhất mỗi cuộc trò chuyện
        let conversationMap = new Map();

        for (let msg of messages) {
            // Xác định partner (người còn lại trong cuộc trò chuyện)
            let partnerId = msg.from._id.toString() === currentUserId.toString()
                ? msg.to._id.toString()
                : msg.from._id.toString();

            if (!conversationMap.has(partnerId)) {
                conversationMap.set(partnerId, msg);
            }
        }

        let result = Array.from(conversationMap.values());
        res.status(200).send(result);
    } catch (error) {
        res.status(500).send({ message: error.message });
    }
});

module.exports = router;
