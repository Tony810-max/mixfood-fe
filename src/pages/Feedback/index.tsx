import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ApiError } from '@/types';
import { CheckCircle2, Loader2, ArrowUpRight } from 'lucide-react';
import { useUiText } from '@/contexts/LanguageContext';
import { useFeedback } from '@/hooks/api/useFeedback';
import type { FeedbackCategory } from '@/services/feedback.service';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { INFORMATION_RESTAURANT, ROUTES } from '@/utils/const';
import InformationLayout from '../Information/InformationLayout';
import { createFeedbackSchema, type FeedbackValues } from './feedbackSchema';

export default function FeedbackPage({ category }: { category: FeedbackCategory }) {
  const ui = useUiText();
  const food = category === 'FOOD';
  const mutation = useFeedback();
  const submitting = useRef(false);
  const [receipt, setReceipt] = useState<number | null>(null);
  const [error, setError] = useState('');
  const form = useForm<FeedbackValues>({ resolver: zodResolver(createFeedbackSchema(ui)), defaultValues: { message: '', context: '', name: '', contact: '' } });

  async function submit(values: FeedbackValues) {
    if (submitting.current) return;
    submitting.current = true;
    setError('');
    try {
      const saved = await mutation.mutateAsync({ ...values, category });
      setReceipt(saved.id);
      form.reset();
    } catch (cause) {
      setError(cause instanceof ApiError && cause.status === 429
        ? ui('Too many submissions. Please wait a minute and try again.')
        : ui('Your feedback could not be sent. Your message is still here; please try again.'));
    } finally { submitting.current = false; }
  }

  return <InformationLayout title={ui(food ? 'Food feedback' : 'Website feedback')} intro={ui(food ? 'Tell us about your meal so we can make your next visit better.' : 'Something not working? Help us make your next visit smoother.')}>
    <nav className="flex flex-wrap gap-3" aria-label={ui('Feedback type')}>
      <Button asChild variant={food ? 'outline' : 'default'}><Link to={ROUTES.FEEDBACK_WEBSITE} aria-current={!food ? 'page' : undefined}>{ui('Website feedback')}</Link></Button>
      <Button asChild variant={food ? 'default' : 'outline'}><Link to={ROUTES.FEEDBACK_FOOD} aria-current={food ? 'page' : undefined}>{ui('Food feedback')}</Link></Button>
    </nav>
    {receipt !== null ? <section className="rounded-2xl bg-secondary p-6 md:p-8" role="status" aria-live="polite">
      <CheckCircle2 className="mb-4 h-8 w-8 text-primary" aria-hidden="true" />
      <h2 className="font-serif text-2xl text-primary">{ui('Thank you. We have received your feedback.')}</h2>
      <p className="mt-3">{ui('Reference #{id}').replace('{id}', String(receipt))}</p>
      <p className="mt-2 text-muted-foreground">{ui('Our team will review your message. If you left contact details, we can follow up with you.')}</p>
      <Button className="mt-6" onClick={() => { setReceipt(null); mutation.reset(); }}>{ui('Send another message')}</Button>
    </section> : <Form {...form}>
      <form onSubmit={form.handleSubmit(submit)} noValidate className="space-y-6">
        <p className="text-sm text-muted-foreground">{ui('Only the description is required. Contact details are optional.')}</p>
        <fieldset disabled={mutation.isPending} className="min-w-0 space-y-6">
          <FormField control={form.control} name="context" render={({ field }) => <FormItem><FormLabel>{ui(food ? 'Dish, visit date or table (optional)' : 'Page or feature (optional)')}</FormLabel><FormControl><Input {...field} maxLength={200} placeholder={ui(food ? 'For example: Pad Thai, table 5, Saturday evening' : 'For example: menu search on my phone')} /></FormControl><FormMessage /></FormItem>} />
          <FormField control={form.control} name="message" render={({ field }) => <FormItem><FormLabel>{ui('What happened?')} *</FormLabel><FormControl><Textarea {...field} rows={6} maxLength={2000} required aria-describedby="feedback-message-hint" placeholder={ui(food ? 'Tell us what went wrong with the dish or your dining experience.' : 'What were you trying to do, and what happened instead?')} /></FormControl><p id="feedback-message-hint" className="text-sm text-muted-foreground">{ui('10–2,000 characters. Please do not include passwords, verification codes or payment details.')}</p><FormMessage /></FormItem>} />
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            <FormField control={form.control} name="name" render={({ field }) => <FormItem><FormLabel>{ui('Your name (optional)')}</FormLabel><FormControl><Input {...field} autoComplete="name" maxLength={100} /></FormControl><FormMessage /></FormItem>} />
            <FormField control={form.control} name="contact" render={({ field }) => <FormItem><FormLabel>{ui('Email or phone (optional)')}</FormLabel><FormControl><Input {...field} maxLength={150} /></FormControl><FormMessage /></FormItem>} />
          </div>
          <p className="text-sm text-muted-foreground">{ui('Your message and contact details are shared with the restaurant team to handle your feedback.')} <Link className="underline underline-offset-4" to={ROUTES.PRIVACY_TERMS}>{ui('Privacy & Terms')}</Link></p>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" size="lg" disabled={mutation.isPending} className="w-full sm:w-auto">{mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}{ui(mutation.isPending ? 'Sending feedback…' : 'Send feedback')}<ArrowUpRight className="h-4 w-4" aria-hidden="true" /></Button>
        </fieldset>
      </form>
    </Form>}
    <aside className="rounded-2xl bg-secondary p-5 text-sm leading-6">
      <p>{ui(food ? 'Still at the restaurant? Please speak to a team member for immediate help with your meal.' : 'Need help right away? Contact the restaurant directly.')}</p>
      <a href={`tel:${INFORMATION_RESTAURANT.phone.replace(/\s/g, '')}`} className="mt-2 inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4">{INFORMATION_RESTAURANT.phone}</a>
    </aside>
  </InformationLayout>;
}
