// One form module per insurance type: { schema, defaultValues({product, me}), toInput(values), Fields }
import * as HEALTH from './HealthQuoteForm.jsx';
import * as PERSONAL_ACCIDENT from './PersonalAccidentQuoteForm.jsx';
import * as TERM_LIFE from './TermLifeQuoteForm.jsx';
import * as MOTOR from './MotorQuoteForm.jsx';

export const QUOTE_FORMS = { HEALTH, PERSONAL_ACCIDENT, TERM_LIFE, MOTOR };
