const ws = require("ws");
const req = require("axios");
const file = require("fs").promises;

const userToken = "SENIN_TOKENIN";
const webhookUrl = "https://discord.com/api/webhooks/SENIN_WEBHOOK_IDIN_QWEQWEQWEQWEQWE/SENIN_WEBHOOK_TOKENIN_XDQWEQWDGMFLŞKGMDFGKSDGMODLŞSFKN";

const BADGE_EMOJIS = {
    "staff": "<:staff:1362105228719034679>",
    "partner": "<:partner:1362105185094336622>",
    "hypesquad": "<:events:1362105087006212456>",
    "bug_hunter_level_1": "<:bughunter1:1362105034157981758>",
    "bug_hunter_level_2": "<:bughunter2:1362105047462314293>",
    "early_supporter": "<:pig:1362105166811103515>",
    "verified_developer": "<:dev:1362105068060676329>",
    "certified_moderator": "<:mod:1362105108170539229>",
    "active_developer": "<:activedev:1362104965065212074>",
    "hypesquad_house_1": "<:bravery:1362105004089147784>",
    "hypesquad_house_2": "<:brilliance:1362105019066748968>",
    "hypesquad_house_3": "<:balance:1362104986330202172>",
    "quest": "<:quest:1362105209496801290>"
};

const TARGET_BADGES = [
    "certified_moderator",
    "verified_developer",
    "early_supporter",
    "bug_hunter_level_1",
    "bug_hunter_level_2",
    "partner",
    "staff"
];

let lastSeq = null;
let heartbeatInterval = null;
let webSocket = null;
let scannedGuilds = new Set();
let isReady = false;
let userGuilds = [];
let isScanning = false;
let processedUserIds = new Set();
let totalScannedMembers = 0;

function hasTargetBadge(user) {
    if (!user || !user.public_flags) return false;
    
    const flags = user.public_flags;
    const badgeMap = {
        "staff": 1 << 0,
        "partner": 1 << 1,
        "hypesquad": 1 << 2,
        "bug_hunter_level_1": 1 << 3,
        "hypesquad_house_1": 1 << 6,
        "hypesquad_house_2": 1 << 7,
        "hypesquad_house_3": 1 << 8,
        "early_supporter": 1 << 9,
        "verified_developer": 1 << 10,
        "certified_moderator": 1 << 11,
        "bug_hunter_level_2": 1 << 14,
        "active_developer": 1 << 22
    };

    for (const badge of TARGET_BADGES) {
        if (badgeMap[badge] && (flags & badgeMap[badge]) !== 0) {
            return true;
        }
    }
    return false;
}

function getBadgeNamesWithEmoji(user) {
    if (!user || !user.public_flags) return [];
    
    const flags = user.public_flags;
    const badgeList = [];
    const badgeMap = {
        "staff": 1 << 0,
        "partner": 1 << 1,
        "hypesquad": 1 << 2,
        "bug_hunter_level_1": 1 << 3,
        "hypesquad_house_1": 1 << 6,
        "hypesquad_house_2": 1 << 7,
        "hypesquad_house_3": 1 << 8,
        "early_supporter": 1 << 9,
        "verified_developer": 1 << 10,
        "certified_moderator": 1 << 11,
        "bug_hunter_level_2": 1 << 14,
        "active_developer": 1 << 22
    };

    for (const [name, bit] of Object.entries(badgeMap)) {
        if ((flags & bit) !== 0) {
            const emoji = BADGE_EMOJIS[name] || "🔹";
            badgeList.push(emoji);
        }
    }
    return badgeList;
}

async function sendSingleWebhook(account) {
    const badgeDisplay = account.badges.join(' ') || "🔹 Yok";
    const createdAt = new Date(account.createdAt);
    const now = new Date();
    const diffDays = Math.floor((now - createdAt) / (1000 * 60 * 60 * 24));
    
    let ageEmoji = "🆕";
    if (diffDays > 365) ageEmoji = "📅";
    else if (diffDays > 180) ageEmoji = "📆";
    else if (diffDays > 90) ageEmoji = "📋";
    else if (diffDays > 30) ageEmoji = "📌";

    const embed = {
        title: "🎯 HEDEF ROZET BULUNDU!",
        description: `**${account.username}#${account.discriminator}**`,
        color: 0xff0000,
        fields: [
            { name: "🆔 ID", value: `\`${account.id}\``, inline: true },
            { name: "🏷️ Rozetler", value: badgeDisplay, inline: true },
            { name: "📁 Sunucu", value: account.guildName, inline: true },
            { name: `${ageEmoji} Oluşturulma`, value: `${createdAt.toLocaleDateString()} (${diffDays} gün önce)`, inline: true },
        ],
        footer: {
            text: `🕒 Bulunma zamanı: ${new Date().toLocaleString()}`
        },
        timestamp: new Date().toISOString()
    };

    try {
        await req.post(webhookUrl, {
            content: `**${account.username}**`,
            embeds: [embed]
        });
        console.log(`${account.username} gonderdim oc`);
    } catch (err) {
        console.error("error cikti kardis bak", err.message);
    }
}

async function getGuildMembersAlt(guildId, guildName) {
    try {
        console.log(`${guildName} uyelerini aliyoz (alternatif)...`);
        
        let totalFound = 0;
        let offset = 0;
        let hasMore = true;
        let retryCount = 0;

        try {
            const channels = await req.get(`https://discord.com/api/v9/guilds/${guildId}/channels`, {
                headers: {
                    "Authorization": userToken,
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
                },
                timeout: 30000
            });

            console.log(`${channels.data.length} kanal bulduk taramaya geciyoz`);

            for (const channel of channels.data) {
                if (channel.type === 0) {
                    try {
                        const messages = await req.get(
                            `https://discord.com/api/v9/channels/${channel.id}/messages?limit=100`,
                            {
                                headers: {
                                    "Authorization": userToken,
                                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
                                },
                                timeout: 20000
                            }
                        );

                        for (const msg of messages.data) {
                            if (msg.author && msg.author.id && !processedUserIds.has(msg.author.id)) {
                                processedUserIds.add(msg.author.id);
                                totalFound++;
                                if (!msg.author.bot && hasTargetBadge(msg.author)) {
                                    const badges = getBadgeNamesWithEmoji(msg.author);
                                    const entry = {
                                        username: msg.author.username,
                                        discriminator: msg.author.discriminator || "0",
                                        id: msg.author.id,
                                        globalName: msg.author.global_name || null,
                                        badges: badges,
                                        guildName: guildName,
                                        guildId: guildId,
                                        avatar: msg.author.avatar ? `https://cdn.discordapp.com/avatars/${msg.author.id}/${msg.author.avatar}.png` : null,
                                        createdAt: new Date(msg.author.id / 4194304 + 1420070400000).toISOString()
                                    };
                                    await sendSingleWebhook(entry);
                                }
                            }
                        }
                        console.log(`#${channel.name} kanalindan ${messages.data.length} tane mesaj aldik`);
                        await new Promise(r => setTimeout(r, 200));
                    } catch (err) {}
                }
            }
        } catch (err) {
            console.log(`${guildName} kanallari alinamadi galiba sunucu allaha gitti ${err.message}`);
        }

        try {
            const voiceStates = await req.get(`https://discord.com/api/v9/guilds/${guildId}/voice-states`, {
                headers: {
                    "Authorization": userToken,
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
                },
                timeout: 20000
            });

            for (const vs of voiceStates.data) {
                if (vs.member && vs.member.user && vs.member.user.id && !processedUserIds.has(vs.member.user.id)) {
                    processedUserIds.add(vs.member.user.id);
                    totalFound++;
                    const user = vs.member.user;
                    if (!user.bot && hasTargetBadge(user)) {
                        const badges = getBadgeNamesWithEmoji(user);
                        const entry = {
                            username: user.username,
                            discriminator: user.discriminator || "0",
                            id: user.id,
                            globalName: user.global_name || null,
                            badges: badges,
                            guildName: guildName,
                            guildId: guildId,
                            avatar: user.avatar ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png` : null,
                            createdAt: new Date(user.id / 4194304 + 1420070400000).toISOString()
                        };
                        await sendSingleWebhook(entry);
                    }
                }
            }
        } catch (err) {}

        try {
            const members = await req.get(
                `https://discord.com/api/v9/guilds/${guildId}/members?limit=1000`,
                {
                    headers: {
                        "Authorization": userToken,
                        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
                    },
                    timeout: 30000
                }
            );

            for (const member of members.data) {
                if (member.user && member.user.id && !processedUserIds.has(member.user.id)) {
                    processedUserIds.add(member.user.id);
                    totalFound++;
                    const user = member.user;
                    if (!user.bot && hasTargetBadge(user)) {
                        const badges = getBadgeNamesWithEmoji(user);
                        const entry = {
                            username: user.username,
                            discriminator: user.discriminator || "0",
                            id: user.id,
                            globalName: user.global_name || null,
                            badges: badges,
                            guildName: guildName,
                            guildId: guildId,
                            avatar: user.avatar ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png` : null,
                            createdAt: new Date(user.id / 4194304 + 1420070400000).toISOString()
                        };
                        await sendSingleWebhook(entry);
                    }
                }
            }
            console.log(`endpointten ${members.data.length} uye dondu bende gotume kaydettim.`);
        } catch (err) {
            console.log(`endpoint yarragi yedi ${err.message}`);
        }

        console.log(`${guildName} sunucusunda taramayi bitirdim ${totalFound} kisiyi siktim ve webhooka yollayacam.`);
        return totalFound;

    } catch (err) {
        console.error(`${guildName}yi tararken bisey oldu...`, err.message);
        return 0;
    }
}

async function scanAllGuilds() {
    if (!isReady || isScanning) {
        console.log("bekliom");
        return;
    }
    
    isScanning = true;
    console.log("sunuculari taramaya basliyom");
    
    totalScannedMembers = 0;
    processedUserIds.clear();
    
    try {
        const response = await req.get("https://discord.com/api/v9/users/@me/guilds", {
            headers: {
                "Authorization": userToken,
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
            }
        });

        userGuilds = response.data;
        console.log(`hesapta ${userGuilds.length} sunucu buldum`);

        for (const guild of userGuilds) {
            if (scannedGuilds.has(guild.id)) continue;
            scannedGuilds.add(guild.id);
            
            console.log(`Sunucu: ${guild.name} (${guild.id})`);
            await getGuildMembersAlt(guild.id, guild.name);
            
            await new Promise(r => setTimeout(r, 1000));
        }

    } catch (err) {
        console.error("err. ", err.message);
    }

    console.log(`tarama bitti ve toplam ${processedUserIds.size} benzersiz kullanici idsi donduruldu`);
    
    isScanning = false;
}

function connectWebSocket() {
    if (webSocket && webSocket.readyState === 1) {
        webSocket.close();
    }

    webSocket = new ws("wss://gateway.discord.gg/?v=10&encoding=json");

    webSocket.on("open", function() {
        console.log("gateway baglantı kuruldu sniper baslatiliyor...");
        webSocket.send(JSON.stringify({
            op: 2,
            d: {
                token: userToken,
                intents: 1 << 0,
                properties: {
                    os: "windows",
                    browser: "chrome",
                    device: "pc"
                }
            }
        }));
    });

    webSocket.on("message", function(message) {
        try {
            const rawData = message.data || message;
            if (typeof rawData === "string" && rawData.trim() === "undefined") {
                return;
            }
            
            const packet = JSON.parse(rawData);
            const opcode = packet.op;
            const data = packet.d;
            const type = packet.t;
            const seq = packet.s;

            if (seq) lastSeq = seq;

            if (opcode === 10) {
                if (heartbeatInterval) clearInterval(heartbeatInterval);
                heartbeatInterval = setInterval(() => {
                    if (webSocket && webSocket.readyState === 1) {
                        webSocket.send(JSON.stringify({ op: 1, d: lastSeq }));
                    }
                }, data.heartbeat_interval);
                console.log("heartbeat atildi");
            }

            if (type === "READY") {
                console.log("ready alindi, tarama basliyo");
                isReady = true;
                setTimeout(scanAllGuilds, 5000);
            }

        } catch (err) {
            console.error("parse err. ", err.message);
        }
    });

    webSocket.on("close", function(code, reason) {
        console.log(`socket baglantisi kapandi.  ${code} - ${reason || "Bilinmiyor"}`);
        isReady = false;
        if (heartbeatInterval) clearInterval(heartbeatInterval);
        setTimeout(connectWebSocket, 5000);
    });

    webSocket.on("error", function(err) {
        console.error("socket err. ", err.message);
        webSocket.close();
    });
}

async function init() {
    console.log("sikis baslıyo");
    connectWebSocket();

    setInterval(() => {
        if (isReady && !isScanning) {
            console.log("periyodik sikis basliyor");
            scannedGuilds.clear();
            processedUserIds.clear();
            scanAllGuilds();
        }
    }, 30 * 60 * 1000);
}

init();
