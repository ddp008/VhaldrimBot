const {
  Client,
  GatewayIntentBits,
  PermissionsBitField,
  ChannelType,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  EmbedBuilder,
} = require("discord.js");
const transcripts = require("discord-html-transcripts");
const mc = require("minecraft-server-util");
require("dotenv").config();

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

const CEO_ROLE_ID = process.env.CEO_ROLE_ID;
const SUPPORT_ROLE_ID = process.env.SUPPORT_ROLE_ID;

const cooldown = new Map();
let manutencao = false;
let statusMessage = null;
let ultimaAtualizacao = Date.now();

const tipos = {
  suporte: {
    nome: "Suporte / Ajuda",
    emoji: "🛠️",
    prefixo: "suporte",
  },
  parcerias: {
    nome: "Parcerias",
    emoji: "🤝",
    prefixo: "parceria",
  },
  historia: {
    nome: "Lore / História",
    emoji: "📜",
    prefixo: "lore",
  },
  doacao: {
    nome: "Doação / Requisito",
    emoji: "💰",
    prefixo: "apoio",
  },
  entrevista: {
    nome: "Entrevista",
    emoji: "🎤",
    prefixo: "entrevista",
  },
};

function isStaff(member) {
  return (
    member?.roles?.cache?.has(SUPPORT_ROLE_ID) ||
    member?.roles?.cache?.has(CEO_ROLE_ID)
  );
}

function isTicketChannel(channel) {
  return (
    channel &&
    channel.type === ChannelType.GuildText &&
    channel.parentId === process.env.TICKET_CATEGORY_ID &&
    typeof channel.topic === "string" &&
    channel.topic.includes("owner:")
  );
}

function getOwnerId(channel) {
  if (!channel?.topic) return null;
  const match = channel.topic.match(/owner:(\d+)/);
  return match ? match[1] : null;
}

function safeUsername(username) {
  return username
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 12);
}

function safeSetImage(embed, url) {
  if (url && /^https?:\/\/.+(\.png|\.jpg|\.jpeg|\.webp|\.gif)(\?.*)?$/i.test(url)) {
    embed.setImage(url);
  }
  return embed;
}

function tempoRelativo() {
  const segundos = Math.floor((Date.now() - ultimaAtualizacao) / 1000);
  if (segundos < 60) return "Atualizado agora";
  const minutos = Math.floor(segundos / 60);
  if (minutos === 1) return "Atualizado há 1 minuto";
  return `Atualizado há ${minutos} minutos`;
}

async function sendCommandLog(guild, user, commandName, details = "") {
  try {
    const channel = await guild.channels.fetch(process.env.COMMAND_LOG_CHANNEL_ID);
    if (!channel || !channel.isTextBased()) return;

    const embed = new EmbedBuilder()
      .setTitle("Log de comando")
      .addFields(
        { name: "Nick", value: user.username || "Desconhecido" },
        { name: "Comando", value: commandName || "Desconhecido" },
        { name: "Detalhes", value: details || "Sem detalhes" }
      )
      .setColor(0xffcc00)
      .setTimestamp();

    await channel.send({ embeds: [embed] });
  } catch (error) {
    console.log("Erro ao enviar log:", error);
  }
}

/* =======================
   PAINEL
======================= */

function painelEmbed() {
  const embed = new EmbedBuilder()
    .setTitle("⚔️ VhaldrimSMP • Central de Atendimento")
    .setDescription(`
Leia com atenção antes de abrir um ticket.

Abra ticket **somente se realmente precisar da equipe**.

**🛠️ Suporte / Ajuda**
Use para bugs, erros, problemas de acesso ou dúvidas importantes.

**🤝 Parcerias**
Use para propostas de parceria.

**📜 Lore / História**
Use se deseja ajuda com lore ou possui dúvidas sobre a história do servidor.

**💰 Doação / Requisito**
Use para doação voluntária ou requisito/proposta.

**🎤 Entrevista**
Use para agendar entrevista com a equipe.

Tickets sem necessidade podem ser encerrados.
`)
    .setColor(0x8b5cf6)
    .setFooter({
      text: "© VhaldrimSMP - Todos os direitos reservados.",
    });

  return safeSetImage(embed, process.env.TICKET_IMAGE_URL);
}

function painelMenu() {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId("ticket_menu")
      .setPlaceholder("Escolha o tipo de atendimento")
      .addOptions(
        {
          label: "Suporte / Ajuda",
          value: "suporte",
          emoji: "🛠️",
          description: "Problemas, dúvidas ou erros no servidor",
        },
        {
          label: "Parcerias",
          value: "parcerias",
          emoji: "🤝",
          description: "Propostas de parceria",
        },
        {
          label: "Lore / História",
          value: "historia",
          emoji: "📜",
          description: "Ajuda com lore ou dúvidas da história",
        },
        {
          label: "Doação / Requisito",
          value: "doacao",
          emoji: "💰",
          description: "Doação voluntária ou requisito/proposta",
        },
        {
          label: "Entrevista",
          value: "entrevista",
          emoji: "🎤",
          description: "Agendar entrevista com a equipe",
        }
      )
  );
}

async function garantirPainel() {
  const guild = await client.guilds.fetch(process.env.GUILD_ID);
  const channel = await guild.channels.fetch(process.env.PANEL_CHANNEL_ID);
  if (!channel || !channel.isTextBased()) return;

  const messages = await channel.messages.fetch({ limit: 20 });

  const existingPanel = messages.find(
    (m) =>
      m.author.id === client.user.id &&
      m.embeds.length > 0 &&
      m.embeds[0].title &&
      m.embeds[0].title.includes("Central de Atendimento")
  );

  if (existingPanel) return;

  await channel.send({
    embeds: [painelEmbed()],
    components: [painelMenu()],
  });
}

/* =======================
   TICKETS
======================= */

function ticketButtons() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("assumir_ticket")
      .setLabel("Assumir")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId("resolver_ticket")
      .setLabel("Ticket Resolvido")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId("cancelar_ticket")
      .setLabel("Cancelar Ticket")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("fechar_ticket")
      .setLabel("Fechar")
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId("duvidas_ticket")
      .setLabel("Dúvidas")
      .setStyle(ButtonStyle.Secondary)
  );
}

function getTicketMessage(tipo, userMention) {
  switch (tipo) {
    case "suporte":
      return `
Olá ${userMention}

Descreva **detalhadamente** o problema ou ajuda que você precisa.

Informe:
• O que aconteceu
• Onde aconteceu
• Se apareceu algum erro
`;
    case "parcerias":
      return `
Olá ${userMention}

Este ticket é para **propostas de parceria**.

Explique:
• Qual parceria você deseja
• Objetivo da parceria
• Onde podemos entrar em contato
`;
    case "historia":
      return `
Olá ${userMention}

Este ticket é destinado a **assuntos de lore / história**.

Informe abaixo se você:
• deseja ajuda para desenvolver sua lore
ou
• possui dúvida sobre a história do servidor
`;
    case "doacao":
      return `
Olá ${userMention}

Este ticket é para:
• **Doação**
ou
• **Requisito**

Explique com clareza seu caso para que a equipe possa analisar.
`;
    case "entrevista":
      return `
Olá ${userMention}

Este ticket é para **agendamento de entrevista**.

Informe:
📅 Data disponível
⏰ Horário disponível
`;
    default:
      return `Olá ${userMention}\n\nExplique detalhadamente o motivo do ticket.`;
  }
}

async function createTicket(interaction, tipo) {
  const existing = interaction.guild.channels.cache.find(
    (c) =>
      c.parentId === process.env.TICKET_CATEGORY_ID &&
      c.topic &&
      c.topic.includes(`owner:${interaction.user.id}`)
  );

  if (existing) {
    return interaction.reply({
      content: `Você já possui um ticket aberto: ${existing}`,
      ephemeral: true,
    });
  }

  const userId = interaction.user.id;
  const lastUse = cooldown.get(userId);
  const remaining = lastUse ? lastUse - Date.now() : 0;

  if (remaining > 0) {
    return interaction.reply({
      content: `⏳ Aguarde ${Math.ceil(remaining / 1000)} segundos para abrir outro ticket.`,
      ephemeral: true,
    });
  }

  cooldown.set(userId, Date.now() + 60000);

  const channelName = `${tipos[tipo].prefixo}-${safeUsername(interaction.user.username)}`;

  const channel = await interaction.guild.channels.create({
    name: channelName,
    type: ChannelType.GuildText,
    parent: process.env.TICKET_CATEGORY_ID,
    topic: `owner:${interaction.user.id}|tipo:${tipo}`,
    permissionOverwrites: [
      {
        id: interaction.guild.roles.everyone.id,
        deny: [PermissionsBitField.Flags.ViewChannel],
      },
      {
        id: interaction.user.id,
        allow: [
          PermissionsBitField.Flags.ViewChannel,
          PermissionsBitField.Flags.SendMessages,
          PermissionsBitField.Flags.ReadMessageHistory,
        ],
      },
      {
        id: SUPPORT_ROLE_ID,
        allow: [
          PermissionsBitField.Flags.ViewChannel,
          PermissionsBitField.Flags.SendMessages,
          PermissionsBitField.Flags.ReadMessageHistory,
        ],
      },
      {
        id: CEO_ROLE_ID,
        allow: [
          PermissionsBitField.Flags.ViewChannel,
          PermissionsBitField.Flags.SendMessages,
          PermissionsBitField.Flags.ReadMessageHistory,
        ],
      },
    ],
  });

  const embed = new EmbedBuilder()
    .setTitle(`🎫 Ticket • ${tipos[tipo].nome}`)
    .setDescription(getTicketMessage(tipo, `${interaction.user}`))
    .setColor(0x8b5cf6)
    .setFooter({
      text: "© VhaldrimSMP - Todos os direitos reservados.",
    });

  safeSetImage(embed, process.env.TICKET_IMAGE_URL);

  await channel.send({
    content: `<@&${SUPPORT_ROLE_ID}>`,
    embeds: [embed],
    components: [ticketButtons()],
  });

  await sendCommandLog(
    interaction.guild,
    interaction.user,
    "abrir_ticket",
    `Tipo: ${tipo} | Canal: #${channel.name}`
  );

  return interaction.reply({
    content: `Seu ticket foi criado: ${channel}`,
    ephemeral: true,
  });
}

async function archiveTicket(channel, guild, reasonText) {
  const ownerId = getOwnerId(channel);
  if (ownerId) cooldown.delete(ownerId);

  const attachment = await transcripts.createTranscript(channel, {
    filename: `transcript-${channel.name}.html`,
  });

  const logChannel = await guild.channels.fetch(process.env.LOG_CHANNEL_ID);
  if (logChannel && logChannel.isTextBased()) {
    await logChannel.send({
      content: `📁 ${reasonText}: ${channel.name}`,
      files: [attachment],
    });
  }

  await channel.setParent(process.env.ARCHIVE_CATEGORY_ID);
  await channel.permissionOverwrites.edit(guild.roles.everyone.id, {
    SendMessages: false,
  });
}

/* =======================
   STATUS
======================= */

async function atualizarStatus() {
  ultimaAtualizacao = Date.now();

  try {
    const guild = await client.guilds.fetch(process.env.GUILD_ID);
    const channel = await guild.channels.fetch(process.env.STATUS_CHANNEL_ID);
    if (!channel || !channel.isTextBased()) return;

    let status = "🔴 Offline";
    let online = 0;
    let max = 0;
    let lista = "Nenhum jogador online.";

    if (manutencao) {
      status = "🟡 Em manutenção";
    } else {
      try {
        const res = await mc.status(
          process.env.MC_SERVER_IP,
          parseInt(process.env.MC_SERVER_PORT)
        );

        status = "🟢 Online";
        online = res.players.online;
        max = res.players.max;

        if (res.players.sample && res.players.sample.length > 0) {
          lista = res.players.sample.map((p) => `• ${p.name}`).join("\n");
        }
      } catch {
        status = "🔴 Offline";
      }
    }

    const embed = new EmbedBuilder()
      .setTitle("⚔️ VhaldrimSMP • Status do Servidor")
      .setColor(
        status === "🟢 Online"
          ? 0x3ba55d
          : status === "🟡 Em manutenção"
          ? 0xf1c40f
          : 0xed4245
      )
      .addFields(
        {
          name: "Status",
          value: `\`\`\`${status}\`\`\``,
          inline: true,
        },
        {
          name: "Jogadores",
          value: `\`\`\`${online}/${max}\`\`\``,
          inline: true,
        },
        {
          name: "IP do Servidor",
          value: `\`\`\`${process.env.MC_SERVER_IP}\`\`\``,
        },
        {
          name: "Jogadores Online",
          value: lista.length > 1000 ? `${lista.slice(0, 1000)}...` : lista,
        }
      )
      .setFooter({
        text: `🔄 ${tempoRelativo()} • © VhaldrimSMP - Todos os direitos reservados.`,
      });

    safeSetImage(embed, process.env.STATUS_IMAGE_URL);

    if (!statusMessage) {
      const msgs = await channel.messages.fetch({ limit: 10 });
      statusMessage = msgs.find(
        (m) =>
          m.author.id === client.user.id &&
          m.embeds.length > 0 &&
          m.embeds[0].title &&
          m.embeds[0].title.includes("Status do Servidor")
      );

      if (!statusMessage) {
        statusMessage = await channel.send({ embeds: [embed] });
      } else {
        await statusMessage.edit({ embeds: [embed] });
      }
    } else {
      await statusMessage.edit({ embeds: [embed] });
    }
  } catch (err) {
    console.log("Erro status:", err);
  }
}

/* =======================
   EVENTOS
======================= */

client.once("ready", async () => {
  console.log(`Bot online como ${client.user.tag}`);

  await garantirPainel();
  await atualizarStatus();
  setInterval(atualizarStatus, 600000);
});

client.on("interactionCreate", async (interaction) => {
  try {
    if (interaction.isStringSelectMenu() && interaction.customId === "ticket_menu") {
      return await createTicket(interaction, interaction.values[0]);
    }

    if (interaction.isButton()) {
      const channel = interaction.channel;

      if (!isTicketChannel(channel)) {
        return interaction.reply({
          content: "Este botão só pode ser usado em tickets.",
          ephemeral: true,
        });
      }

      const ownerId = getOwnerId(channel);

      if (interaction.customId === "assumir_ticket") {
        await sendCommandLog(
          interaction.guild,
          interaction.user,
          "assumir_ticket",
          `Canal: #${channel.name}`
        );

        return interaction.reply({
          content: `${interaction.user} assumiu este ticket.`,
        });
      }

      if (interaction.customId === "resolver_ticket") {
        if (!isStaff(interaction.member)) {
          return interaction.reply({
            content: "❌ Apenas a equipe pode resolver tickets.",
            ephemeral: true,
          });
        }

        await channel.send("✅ Ticket marcado como resolvido.");

        await sendCommandLog(
          interaction.guild,
          interaction.user,
          "resolver_ticket",
          `Canal: #${channel.name}`
        );

        await archiveTicket(channel, interaction.guild, "Ticket resolvido");

        return interaction.reply({
          content: "✅ Ticket resolvido e arquivado.",
          ephemeral: true,
        });
      }

      if (interaction.customId === "cancelar_ticket") {
        if (interaction.user.id !== ownerId && !isStaff(interaction.member)) {
          return interaction.reply({
            content: "❌ Apenas quem abriu ou a equipe pode cancelar.",
            ephemeral: true,
          });
        }

        await sendCommandLog(
          interaction.guild,
          interaction.user,
          "cancelar_ticket",
          `Canal: #${channel.name}`
        );

        await archiveTicket(channel, interaction.guild, "Ticket cancelado");

        return interaction.reply({
          content: "📁 Ticket cancelado e arquivado.",
          ephemeral: true,
        });
      }

      if (interaction.customId === "fechar_ticket") {
        if (!isStaff(interaction.member)) {
          return interaction.reply({
            content: "❌ Apenas a equipe pode fechar tickets.",
            ephemeral: true,
          });
        }

        await sendCommandLog(
          interaction.guild,
          interaction.user,
          "fechar_ticket",
          `Canal: #${channel.name}`
        );

        await archiveTicket(channel, interaction.guild, "Ticket fechado");

        return interaction.reply({
          content: "📁 Ticket fechado e arquivado.",
          ephemeral: true,
        });
      }

      if (interaction.customId === "duvidas_ticket") {
        return interaction.reply({
          content: `📌 Dúvidas comuns:

• Leia os canais principais do Discord
• Confira anúncios e regras
• Use o ticket somente se realmente precisar da equipe`,
          ephemeral: true,
        });
      }
    }

    if (interaction.isChatInputCommand()) {
      if (!isStaff(interaction.member)) {
        return interaction.reply({
          content: "❌ Apenas a equipe pode usar este comando.",
          ephemeral: true,
        });
      }

      if (interaction.commandName === "add") {
        if (!isTicketChannel(interaction.channel)) {
          return interaction.reply({
            content: "❌ Esse comando só pode ser usado em tickets.",
            ephemeral: true,
          });
        }

        const user = interaction.options.getUser("user");

        await interaction.channel.permissionOverwrites.edit(user.id, {
          ViewChannel: true,
          SendMessages: true,
          ReadMessageHistory: true,
        });

        await sendCommandLog(
          interaction.guild,
          interaction.user,
          "/add",
          `Adicionado: ${user.username} | Canal: #${interaction.channel.name}`
        );

        return interaction.reply({
          content: `✅ ${user} foi adicionado ao ticket.`,
        });
      }

      if (interaction.commandName === "remove") {
        if (!isTicketChannel(interaction.channel)) {
          return interaction.reply({
            content: "❌ Esse comando só pode ser usado em tickets.",
            ephemeral: true,
          });
        }

        const user = interaction.options.getUser("user");
        const ownerId = getOwnerId(interaction.channel);

        if (user.id === ownerId) {
          return interaction.reply({
            content: "❌ Você não pode remover o dono do ticket.",
            ephemeral: true,
          });
        }

        await interaction.channel.permissionOverwrites.delete(user.id);

        await sendCommandLog(
          interaction.guild,
          interaction.user,
          "/remove",
          `Removido: ${user.username} | Canal: #${interaction.channel.name}`
        );

        return interaction.reply({
          content: `✅ ${user} foi removido do ticket.`,
        });
      }

      if (interaction.commandName === "manutencao") {
        const modo = interaction.options.getString("modo");
        manutencao = modo === "on";

        await atualizarStatus();

        await sendCommandLog(
          interaction.guild,
          interaction.user,
          "/manutencao",
          `Modo: ${modo}`
        );

        return interaction.reply({
          content: `🔧 Modo manutenção ${manutencao ? "ativado" : "desativado"}.`,
          ephemeral: true,
        });
      }

      if (interaction.commandName === "agradecer") {
        const tipo = interaction.options.getString("tipo");
        const user = interaction.options.getUser("user");
        const valor = interaction.options.getString("valor");

        const channel = await interaction.guild.channels.fetch(
          process.env.AGRADECIMENTO_CHANNEL_ID
        );

        if (!channel || !channel.isTextBased()) {
          return interaction.reply({
            content: "❌ Canal de agradecimento inválido.",
            ephemeral: true,
          });
        }

        let mensagem = "";

        if (tipo === "boost") {
          mensagem = `✨ Muito obrigado ${user} por apoiar o **VhaldrimSMP** com um boost!

Seu apoio fortalece o servidor e ajuda muito no crescimento do projeto. 💜`;
        }

        if (tipo === "doacao") {
          mensagem = `💰 Muito obrigado ${user} pela doação${valor ? ` de **R$${valor}**` : ""}!

Seu apoio ajuda o **VhaldrimSMP** a continuar crescendo e evoluindo. 🚀`;
        }

        await channel.send(mensagem);

        await sendCommandLog(
          interaction.guild,
          interaction.user,
          "/agradecer",
          `Tipo: ${tipo} | Usuário: ${user.username}${valor ? ` | Valor: ${valor}` : ""}`
        );

        return interaction.reply({
          content: "✅ Agradecimento enviado.",
          ephemeral: true,
        });
      }
    }
  } catch (error) {
    console.log("Erro interactionCreate:", error);

    if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
      await interaction.reply({
        content: "❌ Ocorreu um erro ao processar essa ação.",
        ephemeral: true,
      });
    }
  }
});

client.login(process.env.TOKEN);