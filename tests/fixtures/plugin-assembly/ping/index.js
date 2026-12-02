export default {
  name: 'fixture-ping',
  activate(ctx, options) {
    const name = options.command;
    ctx.registerCommand({
      name,
      usage: name,
      description: 'Print the configured reply',
      create: () => ({ execute: async () => [options.reply] }),
    });
  },
};
