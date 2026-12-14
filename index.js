const { default: makeWASocket, useMultiFileAuthState, downloadMediaMessage } = require('@whiskeysockets/baileys');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const pino = require('pino');
const express = require('express');

const app = express();
app.get('/', (req, res) => res.send('Bot ipo hewani!'));
app.listen(process.env.PORT || 3000);

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });

const phoneNumber = process.env.PHONE_NUMBER;

async function startBot() {
    const { state, saveCreds } = await useMultiFileAuthState('auth_info');

    const sock = makeWASocket({
        auth: state,
        logger: pino({ level: 'silent' }),
        printQRInTerminal: false
    });

    if (!sock.authState.creds.registered && phoneNumber) {
        setTimeout(async () => {
            try {
                let code = await sock.requestPairingCode(phoneNumber);
                console.log(`\n=== PAIRING CODE YAKO NI: ${code} ===\n`);
            } catch (e) {
                console.log("Hitilafu kutengeneza Pairing Code:", e);
            }
        }, 3000);
    }

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('messages.upsert', async ({ messages }) => {
        const msg = messages[0];
        if (!msg.message || msg.key.fromMe) return;

        const sender = msg.key.remoteJid;

        // 1. KU-VIEW STATUS NA KUWEKA KOPA LA KIJANI (💚) KWENYE VICHEKESHO
        if (sender === 'status@broadcast') {
            await new Promise(resolve => setTimeout(resolve, 5000));
            await sock.readMessages([msg.key]);

            try {
                let isFunny = false;
                const caption = msg.message.imageMessage?.caption || msg.message.extendedTextMessage?.text || "";

                if (caption) {
                    const prompt = `Soma ujumbe huu wa WhatsApp status: "${caption}". Je, huu ni utani, kichekesho, au meme? Jibu NDIYO au HAPANA pekee.`;
                    const result = await model.generateContent(prompt);
                    const answer = result.response.text().trim().toUpperCase();
                    if (answer.includes("NDIYO")) isFunny = true;
                } 
                else if (msg.message.imageMessage) {
                    const buffer = await downloadMediaMessage(msg, 'buffer', {});
                    const imagePart = {
                        inlineData: { data: buffer.toString("base64"), mimeType: "image/jpeg" }
                    };
                    const result = await model.generateContent(["Je, picha hii ni kichekesho au meme? Jibu NDIYO au HAPANA pekee.", imagePart]);
                    const answer = result.response.text().trim().toUpperCase();
                    if (answer.includes("NDIYO")) isFunny = true;
                }

                if (isFunny) {
                    await sock.sendMessage(sender, {
                        react: { text: "💚", key: msg.key }
                    }, { statusJidList: [msg.key.participant] });
                }
            } catch (err) {
                console.log("Hitilafu kwenye kuchambua status:", err);
            }
            return;
        }

        // 2. KUJIBU MESEJI ZA BINAFSI KWA GEMINI AI
        const textMessage = msg.message.conversation || msg.message.extendedTextMessage?.text;
        if (textMessage && !sender.endsWith('@g.us')) {
            try {
                const chatPrompt = `Wewe ni msaidizi binafsi wa WhatsApp. Jibu ujumbe huu kwa Kiswahili cha kawaida, kirafiki na kwa ufupi: "${textMessage}"`;
                const replyResult = await model.generateContent(chatPrompt);
                const replyText = replyResult.response.text();

                await sock.sendMessage(sender, { text: replyText }, { quoted: msg });
            } catch (err) {
                console.log("Hitilafu kwenye kujibu meseji:", err);
            }
        }
    });
}

startBot();
  
