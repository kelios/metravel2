import { readYupFormErrors } from '@/utils/yupFormErrors';

type Form = { title: string; 'nested.name': string; 'items[0].name': string };
describe('shared structural Yup error adapter', () => {
    it('keeps the existing first message policy and literal nested/array paths', () => {
        expect(readYupFormErrors<Form>({
            name: 'ValidationError',
            inner: [
                { path: 'title', message: 'required' },
                { path: 'title', message: 'duplicate' },
                { path: 'nested.name', message: 'nested required' },
                { path: 'items[0].name', message: 'item required' },
                { path: '', message: 'root failure' },
                { message: 'second root' },
            ],
        })).toEqual({
            fieldErrors: { title: 'required', 'nested.name': 'nested required', 'items[0].name': 'item required' },
            rootErrors: ['root failure', 'second root'],
        });
    });

    it('retains the root failure for an empty Yup inner array without inventing fields', () => {
        expect(readYupFormErrors<Form>({ name: 'ValidationError', inner: [], message: 'root error' }))
            .toEqual({ fieldErrors: {}, rootErrors: ['root error'] });
    });

    it('does not classify a transport/non-Yup error as validation', () => {
        expect(readYupFormErrors<Form>(new Error('network'))).toBeNull();
        expect(readYupFormErrors<Form>({ name: 'ValidationError' })).toBeNull();
    });
});
