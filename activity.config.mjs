import en from './locales/en.json' with { type: 'json' };
import ru from './locales/ru.json' with { type: 'json' };
import uk from './locales/uk.json' with { type: 'json' };
import be from './locales/be.json' with { type: 'json' };

/** Declarative author configuration. The build passes this to activities.define;
 * the local example's goal translations are never durable achievement grants. */
export default {
  id: 'hello-counter',
  locales: { en, ru, uk, be },
  views: ['overview', 'counter'],
  immersiveViews: ['counter'],
  scopes: ['activity:launch:guest', 'activity:launch:account'],
  availability: { kind: 'permanent' },
};
