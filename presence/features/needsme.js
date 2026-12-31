'use strict';
// The coding agent has been waiting on you for two minutes or more.
module.exports = (card, { session, config, now }) => {
  if (session.status === 'waiting' && now - (session.since || now) > 120000) {
    card.use('needsme');
    const agent = session.agent && config && config.agents && config.agents[session.agent];
    if (agent && agent.needsme) card.text = agent.needsme;
  }
};
