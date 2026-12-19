import { useState } from 'react';
import { Slider } from '@/src/components/ui/slider';
import { useToast } from '@/src/hooks/use-toast';

type ServiceType = 'design' | 'development' | 'both';
type Timeline = 'regular' | 'fast' | 'rush';

const SERVICE_OPTIONS: { value: ServiceType; label: string }[] = [
  { value: 'design', label: 'Only Design' },
  { value: 'development', label: 'Only Development' },
  { value: 'both', label: 'Design + Development' },
];

const TIMELINE_OPTIONS: { value: Timeline; label: string; price?: string }[] = [
  { value: 'rush', label: 'Within 7 Days', price: '+$100/pages' },
  { value: 'fast', label: 'Within 14 Days', price: '+$25/pages' },
  { value: 'regular', label: 'Regular Speed (Based on discussion)' },
];

const BASE_PRICES: Record<ServiceType, { base: number; perPage: number }> = {
  design: { base: 399, perPage: 100 },
  development: { base: 199, perPage: 100 },
  both: { base: 499, perPage: 200 },
};

export function ProjectEstimationCalculator() {
  const { toast } = useToast();

  const [serviceType, setServiceType] = useState<ServiceType>('both');
  const [pages, setPages] = useState<number>(5);
  const [needContent, setNeedContent] = useState<boolean>(false);
  const [needSEO, setNeedSEO] = useState<boolean>(false);
  const [timeline, setTimeline] = useState<Timeline>('regular');

  const calculatePrice = () => {
    const { base, perPage } = BASE_PRICES[serviceType];
    let total = Math.max(base, base + (pages - 1) * perPage);

    if (needContent) total += pages * 50;
    if (needSEO) total += pages * 50;
    if (timeline === 'rush') total += pages * 100;
    if (timeline === 'fast') total += pages * 25;

    return total;
  };

  const calculateAgencyCost = () => {
    const perPage = serviceType === 'both' ? 1000 : 400;
    return 8000 + (pages - 1) * perPage;
  };

  const calculateFreelancerCost = () => {
    const perPage = serviceType === 'both' ? 500 : 200;
    return 3000 + (pages - 1) * perPage;
  };

  const estimatedCost = calculatePrice();
  const agencyCost = calculateAgencyCost();
  const freelancerCost = calculateFreelancerCost();

  const handleCopyEstimate = async () => {
    const serviceLabel =
      SERVICE_OPTIONS.find((item) => item.value === serviceType)?.label ?? serviceType;
    const timelineLabel =
      TIMELINE_OPTIONS.find((item) => item.value === timeline)?.label ?? timeline;
    const addOns = [
      needContent ? 'Content Help' : null,
      needSEO ? 'SEO Optimization' : null,
    ].filter(Boolean);

    const summary = [
      'Webfluin Studio Project Estimate',
      `Service: ${serviceLabel}`,
      `Pages: ${pages}`,
      `Add-ons: ${addOns.length ? addOns.join(', ') : 'None'}`,
      `Timeline: ${timelineLabel}`,
      `With Webfluin Studio: $${estimatedCost.toLocaleString()}`,
      `Typical Agency (min): $${agencyCost.toLocaleString()}`,
      `Regular Freelancer (min): $${freelancerCost.toLocaleString()}`,
    ].join('\n');

    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(summary);
      } else {
        throw new Error('Clipboard unavailable');
      }
      toast({
        title: 'Estimate copied',
        description: `$${estimatedCost.toLocaleString()} quote summary copied to your clipboard.`,
      });
    } catch {
      toast({
        title: 'Copy unavailable',
        description: 'Please copy the estimate details manually from the summary cards.',
        variant: 'destructive',
      });
    }
  };

  return (
    <section id="calculator-section" className="w-full bg-background px-4 py-16 md:px-16 md:py-28">
      <div className="mx-auto max-w-7xl">
        {/* Centered Header */}
        <div className="mb-12 text-center md:mb-16">
          <p className="mb-4 font-mono text-xs uppercase tracking-widest text-muted-foreground">
            Try project estimation calculator
          </p>
          <h2 className="mx-auto max-w-3xl text-3xl font-normal tracking-tight text-foreground text-balance md:text-4xl lg:text-5xl">
            Get premium website within your budget
          </h2>
        </div>

        {/* 2-Column Calculator Grid */}
        <div className="grid grid-cols-1 gap-0 overflow-hidden rounded-2xl lg:grid-cols-2">
          {/* LEFT COLUMN: Calculator Form */}
          <div className="divide-y divide-[#1E1E1E] bg-[#0D0D0D] p-8 lg:p-12">
            {/* Section 1: Service Type */}
            <fieldset className="pb-8">
              <legend className="sr-only">What kind of service do you need?</legend>
              <h3 className="mb-6 text-lg font-medium text-foreground">
                What kind of service do you need?
              </h3>
              <div className="space-y-4">
                {SERVICE_OPTIONS.map((option) => {
                  const isActive = serviceType === option.value;
                  return (
                    <label
                      key={option.value}
                      className="flex cursor-pointer items-center gap-3.5 text-sm text-foreground/90 transition-colors hover:text-white md:text-base"
                    >
                      <input
                        type="radio"
                        name="serviceType"
                        value={option.value}
                        checked={isActive}
                        onChange={() => setServiceType(option.value)}
                        className="peer sr-only"
                      />
                      <span
                        aria-hidden="true"
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-[#FF5656] peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-[#0D0D0D] ${
                          isActive ? 'border-[#FF5656]' : 'border-white/30'
                        }`}
                      >
                        {isActive && <span className="h-2 w-2 rounded-full bg-[#FF5656]" />}
                      </span>
                      <span>{option.label}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            {/* Section 2: Number of Pages */}
            <div className="py-8">
              <h3 className="mb-6 flex items-baseline justify-between gap-4 text-lg font-medium text-foreground">
                <span>Number of pages?</span>
                <span className="text-2xl font-semibold tabular-nums text-[#FF5656]">
                  {pages}
                </span>
              </h3>
              <Slider
                aria-label="Number of pages"
                min={1}
                max={30}
                step={1}
                defaultValue={[5]}
                value={[pages]}
                onValueChange={(values) => {
                  const nextValue = values[0];
                  if (typeof nextValue === 'number') setPages(nextValue);
                }}
              />
              <div className="mt-2 flex items-center justify-between text-xs font-mono tabular-nums text-muted-foreground">
                <span>1</span>
                <span>30</span>
              </div>
            </div>

            {/* Section 3: Add-ons */}
            <fieldset className="py-8">
              <legend className="sr-only">Add-ons</legend>
              <h3 className="mb-6 text-lg font-medium text-foreground">
                Additional add-ons
              </h3>
              <div className="space-y-4">
                <label className="flex cursor-pointer items-center justify-between gap-4 text-sm text-foreground/90 transition-colors hover:text-white md:text-base">
                  <span className="flex items-center gap-3.5">
                    <input
                      type="checkbox"
                      checked={needContent}
                      onChange={(e) => setNeedContent(e.target.checked)}
                      className="peer sr-only"
                    />
                    <span
                      aria-hidden="true"
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-[#FF5656] peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-[#0D0D0D] ${
                        needContent
                          ? 'border-[#FF5656] bg-[#FF5656]'
                          : 'border-white/30 bg-transparent'
                      }`}
                    >
                      {needContent && (
                        <svg
                          viewBox="0 0 12 10"
                          className="h-3 w-3 text-white"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <polyline points="1.5 5.5 4.5 8.5 10.5 1.5" />
                        </svg>
                      )}
                    </span>
                    <span>I will need help with content</span>
                  </span>
                  <span className="shrink-0 font-mono text-xs tabular-nums text-[#FF5656] sm:text-sm">
                    +$50/pages
                  </span>
                </label>

                <label className="flex cursor-pointer items-center justify-between gap-4 text-sm text-foreground/90 transition-colors hover:text-white md:text-base">
                  <span className="flex items-center gap-3.5">
                    <input
                      type="checkbox"
                      checked={needSEO}
                      onChange={(e) => setNeedSEO(e.target.checked)}
                      className="peer sr-only"
                    />
                    <span
                      aria-hidden="true"
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-[#FF5656] peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-[#0D0D0D] ${
                        needSEO
                          ? 'border-[#FF5656] bg-[#FF5656]'
                          : 'border-white/30 bg-transparent'
                      }`}
                    >
                      {needSEO && (
                        <svg
                          viewBox="0 0 12 10"
                          className="h-3 w-3 text-white"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <polyline points="1.5 5.5 4.5 8.5 10.5 1.5" />
                        </svg>
                      )}
                    </span>
                    <span>I want to optimize my website for SEO</span>
                  </span>
                  <span className="shrink-0 font-mono text-xs tabular-nums text-[#FF5656] sm:text-sm">
                    +$50/pages
                  </span>
                </label>
              </div>
            </fieldset>

            {/* Section 4: Timeline */}
            <fieldset className="pt-8">
              <legend className="sr-only">How fast do you need this?</legend>
              <h3 className="mb-6 text-lg font-medium text-foreground">
                How fast do you need this?
              </h3>
              <div className="space-y-4">
                {TIMELINE_OPTIONS.map((option) => {
                  const isActive = timeline === option.value;
                  return (
                    <label
                      key={option.value}
                      className="flex cursor-pointer items-center justify-between gap-4 text-sm text-foreground/90 transition-colors hover:text-white md:text-base"
                    >
                      <span className="flex items-center gap-3.5">
                        <input
                          type="radio"
                          name="timeline"
                          value={option.value}
                          checked={isActive}
                          onChange={() => setTimeline(option.value)}
                          className="peer sr-only"
                        />
                        <span
                          aria-hidden="true"
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-[#FF5656] peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-[#0D0D0D] ${
                            isActive ? 'border-[#FF5656]' : 'border-white/30'
                          }`}
                        >
                          {isActive && <span className="h-2 w-2 rounded-full bg-[#FF5656]" />}
                        </span>
                        <span>{option.label}</span>
                      </span>
                      {option.price && (
                        <span className="shrink-0 font-mono text-xs tabular-nums text-[#FF5656] sm:text-sm">
                          {option.price}
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          </div>

          {/* RIGHT COLUMN: Cost Estimation */}
          <div className="flex min-h-[717.98px] flex-col justify-between rounded-b-2xl border border-white/10 bg-background p-8 lg:rounded-r-2xl lg:rounded-bl-none lg:p-12">
            <div>
              <h3 className="text-2xl font-medium text-foreground">Estimated Cost</h3>
              <p className="mt-2 mb-8 text-sm leading-relaxed text-muted-foreground md:text-base">
                Compare your estimated project investment against typical agency retainers and
                regular freelancer quotes based on your selected scope.
              </p>

              <div className="space-y-5">
                {/* Agency Card */}
                <div className="space-y-3 rounded-2xl bg-muted/50 p-6">
                  <p className="text-sm font-medium text-foreground/80">
                    Typical Agency charges minimum
                  </p>
                  <p className="text-4xl font-bold tabular-nums text-foreground">
                    ${agencyCost.toLocaleString()}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    + Too much extra time &amp; additional cost
                  </p>
                </div>

                {/* Freelancer Card */}
                <div className="space-y-3 rounded-2xl bg-muted/50 p-6">
                  <p className="text-sm font-medium text-foreground/80">
                    Regular Freelancer charges minimum
                  </p>
                  <p className="text-4xl font-bold tabular-nums text-foreground">
                    ${freelancerCost.toLocaleString()}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    + Too much headache &amp; back-and-forth
                  </p>
                </div>

                {/* Webfluin Studio Price Card */}
                <div className="space-y-3 rounded-2xl bg-gradient-to-r from-pink-500 to-orange-500 p-6 text-white">
                  <p className="text-sm font-medium text-white/90">With Webfluin Studio</p>
                  <p className="text-5xl font-bold tabular-nums">
                    ${estimatedCost.toLocaleString()}
                  </p>
                  <p className="text-sm text-white/90">Save your money, time &amp; headache</p>
                </div>
              </div>
            </div>

            <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-6">
              <p className="text-xs text-muted-foreground">
                Instant estimate updates as you adjust options.
              </p>
              <button
                type="button"
                onClick={handleCopyEstimate}
                className="rounded-lg border border-white/15 bg-white/5 px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5656]"
              >
                Copy Estimate
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
