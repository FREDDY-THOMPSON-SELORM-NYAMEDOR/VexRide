module.exports = {
  up: async ({ context: queryInterface, Sequelize }) => {
    await queryInterface.addColumn('groups', 'origin_latitude', { type: Sequelize.FLOAT, allowNull: true });
    await queryInterface.addColumn('groups', 'origin_longitude', { type: Sequelize.FLOAT, allowNull: true });
    await queryInterface.addColumn('groups', 'destination_latitude', { type: Sequelize.FLOAT, allowNull: true });
    await queryInterface.addColumn('groups', 'destination_longitude', { type: Sequelize.FLOAT, allowNull: true });
  },

  down: async ({ context: queryInterface }) => {
    await queryInterface.removeColumn('groups', 'destination_longitude');
    await queryInterface.removeColumn('groups', 'destination_latitude');
    await queryInterface.removeColumn('groups', 'origin_longitude');
    await queryInterface.removeColumn('groups', 'origin_latitude');
  }
};
