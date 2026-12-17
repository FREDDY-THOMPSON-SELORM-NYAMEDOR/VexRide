module.exports = {
  up: async ({ context: queryInterface, Sequelize }) => {
    await queryInterface.addColumn('chat_messages', 'seen_by', {
      type: Sequelize.JSONB,
      allowNull: false,
      defaultValue: []
    });
  },

  down: async ({ context: queryInterface }) => {
    await queryInterface.removeColumn('chat_messages', 'seen_by');
  }
};
