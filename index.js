const fs = require('fs');
const {
  Client,
  GatewayIntentBits,
  EmbedBuilder,
  PermissionsBitField,
  REST,
  Routes,
} = require('discord.js');
const config = require('./config.json');

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers] });
const DATA_FILE = 'information.json';

const commands = [
  {
    name: 'review',
    description: 'Submit a review',
    options: [
      {
        name: 'review',
        type: 3,
        description: 'Your review text',
        required: true,
      },
      {
        name: 'stars',
        type: 4,
        description: 'Rating (stars)',
        required: true,
        choices: [
          { name: '⭐⭐⭐⭐⭐', value: 5 },
          { name: '⭐⭐⭐⭐', value: 4 },
          { name: '⭐⭐⭐', value: 3 },
          { name: '⭐⭐', value: 2 },
          { name: '⭐', value: 1 },
        ],
      },
      {
        name: 'attachment',
        type: 11,
        description: 'Optional attachment',
        required: false,
      },
    ],
  },
  {
    name: 'restore',
    description: 'Restore all reviews from information.json'
  }
];

const rest = new REST({ version: '10' }).setToken(config.token);

(async () => {
  try {
    await rest.put(
      Routes.applicationGuildCommands(config.clientId, config.guildId),
      { body: commands },
    );
    console.log('Successfully registered application commands.');
  } catch (error) {
    console.error('Error registering application commands:', error);
  }
})();

client.once('ready', () => {
  console.log(`Connected as ${client.user.tag}`);
});

client.on('error', (error) => console.error('Client error:', error));
client.on('shardError', (error) => console.error('Shard error:', error));
process.on('unhandledRejection', (reason) => console.error('Unhandled rejection:', reason));

const loadVouches = () => {
  if (!fs.existsSync(DATA_FILE)) {
    return [];
  }

  try {
    const rawData = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(rawData);

    if (!Array.isArray(parsed)) {
      throw new Error('Invalid vouch data format');
    }

    return parsed;
  } catch (error) {
    console.error('Failed to read vouch data:', error);
    return null;
  }
};

const saveVouches = (data) => {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
};

client.on('interactionCreate', async interaction => {
  if (!interaction.isChatInputCommand()) return;

  if (interaction.commandName === 'review') {
    try {
      await interaction.deferReply();

      const review = interaction.options.getString('review');
      const stars = interaction.options.getInteger('stars');
      const attachment = interaction.options.getAttachment('attachment');

      const data = loadVouches();
      if (data === null) {
        return interaction.editReply({ content: 'Vouch data is corrupted. Please contact an admin.' });
      }

      const id = data.length + 1;

      const userData = {
        id: id,
        author: interaction.user.tag,
        authorId: interaction.user.id,
        avatar: interaction.user.displayAvatarURL({ dynamic: true }),
        rating: stars,
        review: review,
        timestamp: new Date().toISOString(),
        attachment: attachment ? attachment.url : null,
      };

      data.push(userData);

      try {
        saveVouches(data);
      } catch (error) {
        console.error('Failed to write vouch data:', error);
        return interaction.editReply({ content: 'Could not save your review. Please try again later.' });
      }

      const starsEmoji = '⭐'.repeat(stars);

      const embed = new EmbedBuilder()
        .setTitle('Nouvelle Review')
        .setDescription(`**Auteur:** <@${interaction.user.id}>\n**Étoile(s):** ${starsEmoji}\n**Avis :**\n\`\`\`${review}\`\`\``)
        .setThumbnail(interaction.user.displayAvatarURL({ dynamic: true }))
        .setTimestamp();

      if (attachment) {
        embed.setImage(attachment.url);
      }

      const vouchChannel = client.channels.cache.get(config.vouchChannelId);
      if (!vouchChannel) {
        console.error('Review channel not found.');
        return interaction.editReply({ content: 'Review channel not found. Please contact an admin.' });
      }

      await vouchChannel.send({ embeds: [embed] });
      await interaction.editReply({ content: 'Votre review a été envoyée.', ephemeral: true });
    } catch (error) {
      console.error('Error handling /review:', error);
    }
  } else if (interaction.commandName === 'restore') {
    if (interaction.user.id !== config.ownerId) {
      return interaction.reply({ content: 'You do not have permission to use this command.', ephemeral: true });
    }

    if (fs.existsSync(DATA_FILE)) {
      await interaction.deferReply({ ephemeral: true });

      const data = loadVouches();
      if (data === null) {
        return interaction.editReply({ content: 'Vouch data is corrupted. Restore aborted.', ephemeral: true });
      }

      const vouchChannel = client.channels.cache.get(config.vouchChannelId);

      if (!vouchChannel) {
        return interaction.editReply({ content: 'Review channel not found.', ephemeral: true });
      }

      for (const userData of data) {
        const starsEmoji = '⭐'.repeat(userData.rating);

        const embed = new EmbedBuilder()
          .setTitle('New Review')
          .setDescription(`**Reviewer:** <@${userData.authorId}>\n**Rating:** ${starsEmoji}\n**Review:**\n\`\`\`${userData.review}\`\`\``)
          .setThumbnail(userData.avatar)
          .setTimestamp(new Date(userData.timestamp));

        if (userData.attachment) {
          embed.setImage(userData.attachment);
        }

        await vouchChannel.send({ embeds: [embed] });

        await new Promise(resolve => setTimeout(resolve, 2500));
      }

      await interaction.editReply({ content: 'All vouches have been restored.', ephemeral: true });
    } else {
      await interaction.reply({ content: 'No vouch data found to restore.', ephemeral: true });
    }
  }
});

client.login(config.token);
