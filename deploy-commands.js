const { REST, Routes, SlashCommandBuilder } = require("discord.js");
require("dotenv").config();

const commands = [
  new SlashCommandBuilder()
    .setName("add")
    .setDescription("Adicionar uma pessoa ao ticket atual")
    .addUserOption(option =>
      option.setName("user").setDescription("Usuário").setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName("remove")
    .setDescription("Remover uma pessoa do ticket atual")
    .addUserOption(option =>
      option.setName("user").setDescription("Usuário").setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName("manutencao")
    .setDescription("Ativar ou desativar manutenção")
    .addStringOption(option =>
      option
        .setName("modo")
        .setDescription("on ou off")
        .setRequired(true)
        .addChoices(
          { name: "on", value: "on" },
          { name: "off", value: "off" }
        )
    ),

  new SlashCommandBuilder()
    .setName("agradecer")
    .setDescription("Enviar mensagem de agradecimento")
    .addStringOption(option =>
      option
        .setName("tipo")
        .setDescription("Tipo de apoio")
        .setRequired(true)
        .addChoices(
          { name: "boost", value: "boost" },
          { name: "doacao", value: "doacao" }
        )
    )
    .addUserOption(option =>
      option.setName("user").setDescription("Usuário").setRequired(true)
    )
    .addStringOption(option =>
      option.setName("valor").setDescription("Valor da doação").setRequired(false)
    ),
];

const rest = new REST({ version: "10" }).setToken(process.env.TOKEN);

(async () => {
  try {
    await rest.put(
      Routes.applicationGuildCommands(
        process.env.CLIENT_ID || "1496596902551093429",
        process.env.GUILD_ID
      ),
      { body: commands.map(cmd => cmd.toJSON()) }
    );
    console.log("Comandos registrados.");
  } catch (error) {
    console.error(error);
  }
})();