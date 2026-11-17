'use strict';

module.exports = (aiAssistantService) => ({
  chat: async (ctx) => aiAssistantService.chat(ctx && ctx.body ? ctx.body : {}),
});
