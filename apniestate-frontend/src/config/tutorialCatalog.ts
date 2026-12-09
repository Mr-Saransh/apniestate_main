export type SimulationIconKey =
  | 'folder'
  | 'calendar'
  | 'users'
  | 'phone'
  | 'check'
  | 'plus'
  | 'upload'
  | 'sparkles'
  | 'building'
  | 'wallet'
  | 'cart'
  | 'truck'
  | 'chart'
  | 'clipboard'
  | 'bell'
  | 'shield'
  | 'sliders'
  | 'file'
  | 'clock'
  | 'target'
  | 'home'
  | 'help';

export interface TutorialSimulationStep {
  label: string;
  sublabel: string;
  icon: SimulationIconKey;
  highlight?: boolean;
}

export interface TutorialSlide {
  id: string;
  badge: string;
  title: string;
  whatToDo: string;
  howToDo: string[];
  /** Visual node -> arrow -> node flow showing what clicking/doing leads to what */
  simulationTitle: string;
  simulationSteps: TutorialSimulationStep[];
  /** Optional CSS selector for highlighting a live element on screen with a floating arrow */
  targetSelector?: string;
  tip?: string;
  /** Optional route to jump to directly from overview guide */
  quickRoute?: string;
  quickRouteLabel?: string;
}

export interface PageTutorialBundle {
  pageTitle: string;
  pageSummary: string;
  slides: TutorialSlide[];
}

export interface TutorialUserContext {
  userRole?: string;
  crmRole?: 'BUILDER' | 'CRM_MANAGER' | 'TELECALLER' | 'HR' | 'NONE';
  isHrOnly?: boolean;
  isCrmMode?: boolean;
}

// ─── OVERALL WEB APP WALKTHROUGH (ROLE-AWARE) ─────────────────────────────────

export function getOverallAppSlides(ctx: TutorialUserContext): TutorialSlide[] {
  const isSubcontractor = ctx.userRole === 'SUB_CONTRACTOR';
  const isHr = ctx.isHrOnly || ctx.crmRole === 'HR';
  const isTelecaller = ctx.crmRole === 'TELECALLER';
  const isCrmManager = ctx.crmRole === 'CRM_MANAGER';

  if (isSubcontractor) {
    return [
      {
        id: 'app-sub-overview',
        badge: 'Welcome',
        title: 'Your Sub-Contractor Portal in 3 Steps',
        whatToDo: 'See your assigned project, log your work progress, and submit expenses for fast approval.',
        howToDo: [
          'Open Dashboard to view your active project and pending totals.',
          'Go to My Tasks to update work status as you complete site jobs.',
          'Open Expenses to submit bills with receipt photos for builder approval.',
        ],
        simulationTitle: 'Daily Work Flow',
        simulationSteps: [
          { label: 'View Tasks', sublabel: 'See today’s work', icon: 'clipboard' },
          { label: 'Update Status', sublabel: 'Mark done', icon: 'check', highlight: true },
          { label: 'Submit Bill', sublabel: 'Upload receipt', icon: 'wallet' },
        ],
        tip: 'Approved bills update automatically — no phone follow-up needed.',
        quickRoute: '/subcontractor/dashboard',
        quickRouteLabel: 'Go to Dashboard',
      },
      {
        id: 'app-topbar-basics',
        badge: 'Topbar Guide',
        title: 'Alerts, Help & Your Profile',
        whatToDo: 'Stay updated whenever expenses get approved or new tasks arrive.',
        howToDo: [
          'Tap the Bell icon anytime to view approvals and task alerts.',
          'Tap this ? icon on any page for quick arrows & instructions.',
          'Tap your Initials circle to update your phone number or password.',
        ],
        targetSelector: '[data-tour="topbar-notifications"]',
        simulationTitle: 'Quick Topbar Controls',
        simulationSteps: [
          { label: '? Help Guide', sublabel: 'Page tutorial', icon: 'help', highlight: true },
          { label: 'Bell Alerts', sublabel: 'Approvals & tasks', icon: 'bell' },
          { label: 'Profile Circle', sublabel: 'Account info', icon: 'users' },
        ],
      },
    ];
  }

  if (isHr) {
    return [
      {
        id: 'app-hr-overview',
        badge: 'HR Workspace',
        title: 'Your Complete HRM Flow',
        whatToDo: 'Manage staff records, daily attendance, leave approvals, and monthly salary in one clean workspace.',
        howToDo: [
          'Keep staff profiles updated inside the Employees section.',
          'Mark or verify daily Attendance so salary numbers stay automatic.',
          'Approve or reject Leave requests, then process Monthly Salary.',
        ],
        simulationTitle: 'Monthly HR Cycle',
        simulationSteps: [
          { label: 'Employees', sublabel: 'Staff directory', icon: 'users' },
          { label: 'Attendance', sublabel: 'Daily check-in', icon: 'clock', highlight: true },
          { label: 'Leave', sublabel: 'Approve days', icon: 'calendar' },
          { label: 'Salary', sublabel: 'Final payout', icon: 'wallet', highlight: true },
        ],
        tip: 'Sidebar links on the left jump directly to each HR section.',
        quickRoute: '/crm?tab=hrm-employees',
        quickRouteLabel: 'Open Employees',
      },
      {
        id: 'app-topbar-hr',
        badge: 'Navigation',
        title: 'Topbar Shortcuts Always Stay Ready',
        whatToDo: 'Use the top bar icons anywhere to view notifications, page help, or your profile.',
        howToDo: [
          'Tap the ? button whenever you want arrows explaining a tab.',
          'Tap the Bell icon to see new leave requests right away.',
          'Tap your Avatar circle on the top-right to edit profile settings.',
        ],
        targetSelector: '[data-tour="topbar-notifications"]',
        simulationTitle: 'Topbar Shortcuts',
        simulationSteps: [
          { label: '? Tutorial', sublabel: 'This guide', icon: 'help', highlight: true },
          { label: 'Notifications', sublabel: 'Leave alerts', icon: 'bell' },
          { label: 'My Profile', sublabel: 'Settings', icon: 'users' },
        ],
      },
    ];
  }

  if (isTelecaller) {
    return [
      {
        id: 'app-telecaller-overview',
        badge: 'Telecaller CRM',
        title: 'Your Daily Calling Workflow',
        whatToDo: 'Start on Overview or Leads, call buyers from your folders, and save every follow-up.',
        howToDo: [
          'Open CRM Overview to see Today’s & Overdue follow-up calls first.',
          'Go to Leads, tap a Folder shared with you, and pick an Upload Date.',
          'Call or WhatsApp leads in 1 tap, update their stage, and book site visits.',
        ],
        simulationTitle: 'How Sales Closing Works',
        simulationSteps: [
          { label: 'Pick Folder', sublabel: 'Assigned leads', icon: 'folder' },
          { label: 'Call / WhatsApp', sublabel: '1-tap contact', icon: 'phone', highlight: true },
          { label: 'Set Follow-up', sublabel: 'Pick reminder date', icon: 'calendar' },
          { label: 'Pipeline Won', sublabel: 'Site Visit -> Booked', icon: 'target', highlight: true },
        ],
        tip: 'You only see folders and leads assigned or shared with you by Admin.',
        quickRoute: '/crm?tab=leads',
        quickRouteLabel: 'Open My Leads',
      },
      {
        id: 'app-telecaller-topbar',
        badge: 'Stay Sharp',
        title: 'Never Miss a Follow-Up Alert',
        whatToDo: 'The top bar shows your active CRM portal, help guide, and real-time notifications.',
        howToDo: [
          'Check the red badge on the Bell icon for newly assigned leads or reminders.',
          'Tap ? anytime on Leads, Pipeline, or Follow-ups to see quick instructions.',
        ],
        targetSelector: '[data-tour="topbar-notifications"]',
        simulationTitle: 'Instant Alert Flow',
        simulationSteps: [
          { label: 'New Lead Assigned', sublabel: 'Instant alert', icon: 'bell', highlight: true },
          { label: 'Tap Notification', sublabel: 'Jumps straight there', icon: 'sparkles' },
          { label: 'Start Calling', sublabel: 'Open lead card', icon: 'phone' },
        ],
      },
    ];
  }

  if (isCrmManager) {
    return [
      {
        id: 'app-crm-mgr-flow',
        badge: 'CRM Manager',
        title: 'Full Lead-to-Deal Control',
        whatToDo: 'Import leads into folders, distribute them to telecallers, and track conversions daily.',
        howToDo: [
          'Import CSV sheets or add single leads in Leads.',
          'Use New Folder and Distribute Folders to share work cleanly with telecallers.',
          'Track Sales Pipeline, Follow-ups, Team login activity, and CRM Reports.',
        ],
        simulationTitle: 'CRM Manager Pipeline',
        simulationSteps: [
          { label: 'Create Folders', sublabel: 'Group projects/campaigns', icon: 'folder' },
          { label: 'Import / Add', sublabel: 'Upload date auto-saved', icon: 'upload' },
          { label: 'Distribute', sublabel: 'Give to telecallers', icon: 'users', highlight: true },
          { label: 'Track Deals', sublabel: 'Pipeline & Reports', icon: 'chart', highlight: true },
        ],
        quickRoute: '/crm?tab=leads',
        quickRouteLabel: 'Go to Leads',
      },
      {
        id: 'app-crm-mgr-hrm',
        badge: 'Team & HRM',
        title: 'Monitor Team Performance & Attendance',
        whatToDo: 'Manage telecaller passwords, see who is active, and check HRM attendance from the sidebar.',
        howToDo: [
          'Open Sales Team to view work logs, reset member passwords, or deactivate access.',
          'Expand HRM in the sidebar to check Employees, Attendance, Leave, and Salary.',
        ],
        simulationTitle: 'Team Oversight',
        simulationSteps: [
          { label: 'Sales Team', sublabel: 'Roles & passwords', icon: 'shield' },
          { label: 'Work Logs', sublabel: 'Calls & session time', icon: 'chart', highlight: true },
          { label: 'HRM Section', sublabel: 'Attendance & payroll', icon: 'users' },
        ],
      },
    ];
  }

  // Builder / Admin / Default ERP+CRM Full Guide
  return [
    {
      id: 'app-builder-switcher',
      badge: '1. Big Picture',
      title: 'Two Workspaces in One App: ERP + CRM',
      whatToDo: 'Switch anytime between Construction ERP (build sites) and Sales CRM (sell units & manage team).',
      howToDo: [
        'Use the ERP | CRM switcher at the top of the left sidebar.',
        'ERP handles Projects, Materials, Labour, Site Progress, Finance & Sub-Contractors.',
        'CRM handles Lead Folders, Telecallers, Pipeline, Customers, Properties & HRM.',
      ],
      targetSelector: '[data-tour="sidebar-mode-switcher"]',
      simulationTitle: 'Switch Worlds in 1 Click',
      simulationSteps: [
        { label: 'ERP Mode', sublabel: 'Build & spend', icon: 'building', highlight: true },
        { label: '1-Click Toggle', sublabel: 'Left sidebar top', icon: 'sliders' },
        { label: 'CRM Mode', sublabel: 'Leads, sales & HR', icon: 'sparkles', highlight: true },
      ],
      tip: 'Your active project dropdown stays at the top-left when you are in ERP mode.',
    },
    {
      id: 'app-builder-project',
      badge: '2. Project Switcher',
      title: 'Pick Your Active Site First (ERP)',
      whatToDo: 'Almost every ERP screen (Finance, Purchase, Operations, Progress) filters by the project selected at top-left.',
      howToDo: [
        'Click the Project Name in the blue Topbar to switch between construction sites.',
        'Tap "+ New Project" inside that menu if you are starting a fresh site.',
      ],
      targetSelector: '[data-tour="topbar-switcher"]',
      simulationTitle: 'Project Context Flow',
      simulationSteps: [
        { label: 'Topbar Project', sublabel: 'Pick active site', icon: 'building', highlight: true },
        { label: 'All ERP Pages', sublabel: 'Auto-filter to site', icon: 'chart' },
        { label: 'Zero Mix-ups', sublabel: 'Clean per-site totals', icon: 'check' },
        ],
      quickRoute: '/projects',
      quickRouteLabel: 'See All Projects',
    },
    {
      id: 'app-builder-erp-cycle',
      badge: '3. Construction Flow',
      title: 'How Site Operations Run Smoothly',
      whatToDo: 'Follow this simple 4-part construction loop from material planning to money tracking.',
      howToDo: [
        'Purchase: Plan BOQ quantities, raise Requirements, place Orders, receive Stock.',
        'Operations: Mark daily Labour attendance & log Machinery/Equipment.',
        'Progress: Submit Daily Progress (DPR) & hit Milestones on schedule.',
        'Finance: Record Cashbook, Expenses, Vendor Dues & Client Invoices.',
      ],
      simulationTitle: 'Site-to-Accounts Loop',
      simulationSteps: [
        { label: 'Purchase', sublabel: 'BOQ -> PO -> Stock', icon: 'cart' },
        { label: 'Site Ops', sublabel: 'Labour & DPR', icon: 'clipboard' },
        { label: 'Progress', sublabel: 'Milestones %', icon: 'chart', highlight: true },
        { label: 'Finance', sublabel: 'Bills & Budgets', icon: 'wallet', highlight: true },
      ],
      quickRoute: '/dashboard',
      quickRouteLabel: 'Open Command Center',
    },
    {
      id: 'app-builder-crm-cycle',
      badge: '4. Sales & Leads Flow',
      title: 'How Lead Folders & Telecallers Work',
      whatToDo: 'Keep thousands of leads super tidy using Folders, Upload Dates, and 1-click access control.',
      howToDo: [
        'Create Folders in CRM Leads (for campaigns/projects) and import leads.',
        'Click "Distribute Folders" so each telecaller ONLY sees their own folders.',
        'Filter by Upload Date chips, select leads, and assign or move them in seconds.',
      ],
      simulationTitle: 'Zero-Waste Sales Flow',
      simulationSteps: [
        { label: 'Folders', sublabel: 'Organize by source', icon: 'folder' },
        { label: 'Share Folder', sublabel: 'Pick telecallers', icon: 'users', highlight: true },
        { label: 'Date Filter', sublabel: 'Track daily uploads', icon: 'calendar' },
        { label: 'Won Deals', sublabel: 'Pipeline -> Payment', icon: 'target', highlight: true },
      ],
      quickRoute: '/crm?tab=leads',
      quickRouteLabel: 'Open CRM Leads',
    },
    {
      id: 'app-builder-topbar',
      badge: '5. Quick Controls',
      title: 'Help (?), Notifications & Account Menu',
      whatToDo: 'Use the three buttons on the top-right anytime without leaving your work.',
      howToDo: [
        'Tap ? on ANY screen for step-by-step arrows made specifically for that page.',
        'Tap the Bell to review pending approvals, overdue calls, or low-stock alerts.',
        'Tap your Initials circle for Company Profile, Team Access, and Account settings.',
      ],
      targetSelector: '[data-tour="topbar-help"]',
      simulationTitle: 'Always-Available Help',
      simulationSteps: [
        { label: '? Tutorial', sublabel: 'Guide for this page', icon: 'help', highlight: true },
        { label: 'Bell Alerts', sublabel: 'Instant notifications', icon: 'bell' },
        { label: 'Avatar', sublabel: 'Profile & logout', icon: 'users' },
      ],
    },
  ];
}

// ─── PAGE & TAB SPECIFIC TUTORIAL RESOLVER ──────────────────────────────────────

function resolveCrmTutorial(tab: string, ctx: TutorialUserContext): PageTutorialBundle {
  const isTelecaller = ctx.crmRole === 'TELECALLER';
  const isManagerOrBuilder = ctx.crmRole === 'BUILDER' || ctx.crmRole === 'CRM_MANAGER';

  switch (tab) {
    case 'leads':
      if (isTelecaller) {
        return {
          pageTitle: 'Leads Workspace',
          pageSummary: 'Open your folders, filter by upload date, call buyers fast, and save updates.',
          slides: [
            {
              id: 'leads-tc-folders',
              badge: 'Step 1 of 3',
              title: 'Start Inside Your Shared Folders',
              whatToDo: 'Tap any folder card at the top to see the leads assigned or shared with you.',
              howToDo: [
                'Click a Folder box (or "All Leads") to load only those contacts.',
                'Only folders granted to you by Admin / CRM Manager appear here.',
              ],
              targetSelector: '[data-tour="crm-leads-folders"]',
              simulationTitle: 'Picking Your Calling Batch',
              simulationSteps: [
                { label: 'Tap Folder', sublabel: 'Select campaign/site', icon: 'folder', highlight: true },
                { label: 'View Leads', sublabel: 'Loads instantly below', icon: 'users' },
                { label: 'Clear Search', sublabel: 'Or search by phone', icon: 'sparkles' },
              ],
            },
            {
              id: 'leads-tc-dates',
              badge: 'Step 2 of 3',
              title: 'Use Upload Date Chips to Focus Today’s Leads',
              whatToDo: 'Filter fresh leads from any specific upload day with one tap.',
              howToDo: [
                'Tap a date chip like "Today (25)" under Upload Date.',
                'Combine with status pills (New, Contacted, Site Visit) below.',
              ],
              targetSelector: '[data-tour="crm-leads-dates"]',
              simulationTitle: 'Date-Wise Calling',
              simulationSteps: [
                { label: 'Folder Chosen', sublabel: 'Narrow by project', icon: 'folder' },
                { label: 'Tap Upload Date', sublabel: 'Pick exact day', icon: 'calendar', highlight: true },
                { label: 'Call Newest First', sublabel: 'Higher pick-up rate', icon: 'phone' },
              ],
            },
            {
              id: 'leads-tc-call',
              badge: 'Step 3 of 3',
              title: 'Call, WhatsApp & Save Next Follow-Up',
              whatToDo: 'Click a lead row to open full notes, or use quick call/WhatsApp icons directly.',
              howToDo: [
                'Tap the Call or WhatsApp icon on a lead row/card.',
                'Open the lead to log notes, update Status (e.g. Site Visit), and pick a Follow-up date.',
                'Use "+ Add Lead" anytime you get a direct walk-in or referral.',
              ],
              targetSelector: '[data-tour="crm-leads-actions"]',
              simulationTitle: 'Every Call Loop',
              simulationSteps: [
                { label: 'Call / Chat', sublabel: '1-tap dial or WhatsApp', icon: 'phone', highlight: true },
                { label: 'Save Note', sublabel: 'Budget & interest', icon: 'clipboard' },
                { label: 'Set Reminder', sublabel: 'Appears in Follow-ups', icon: 'calendar', highlight: true },
              ],
            },
          ],
        };
      }

      // Builder / CRM Manager
      return {
        pageTitle: 'Leads & Folder Control',
        pageSummary: 'Create clean folders, control who sees them, filter by upload date, and assign leads without lag.',
        slides: [
          {
            id: 'leads-mgr-folders',
            badge: 'Step 1 of 4',
            title: 'Organize Campaigns With Folders',
            whatToDo: 'Group leads neatly by project, source, or campaign just like folders on your computer.',
            howToDo: [
              'Click "+ New Folder" to create a named & color-coded folder.',
              'Tap any folder card to open its leads; hover to rename or edit access.',
              'Click "All Leads" anytime to view every folder together.',
            ],
            targetSelector: '[data-tour="crm-leads-folders"]',
            simulationTitle: 'Folder Organization',
            simulationSteps: [
              { label: 'New Folder', sublabel: 'Name + color tag', icon: 'plus' },
              { label: 'Folder Cards', sublabel: 'Shows total + free', icon: 'folder', highlight: true },
              { label: '1-Click Open', sublabel: 'Filters table below', icon: 'check' },
            ],
          },
          {
            id: 'leads-mgr-distribute',
            badge: 'Step 2 of 4',
            title: 'Share Specific Folders With Telecallers',
            whatToDo: 'Control folder privacy: telecallers ONLY see folders you permit.',
            howToDo: [
              'Click "Distribute Folders" at the top-right of the Folders card.',
              'Check the folders and choose which telecaller(s) get access.',
              'You can also use "Import" (CSV/Excel), "+ Add Lead", or smart "Distribute" at top-right.',
            ],
            targetSelector: '[data-tour="crm-leads-actions"]',
            simulationTitle: 'Easy Folder Distribution',
            simulationSteps: [
              { label: 'Distribute Folders', sublabel: 'Open sharing panel', icon: 'users', highlight: true },
              { label: 'Tick Telecallers', sublabel: 'Grant access per folder', icon: 'shield' },
              { label: 'Instant Sync', sublabel: 'They see only their folders', icon: 'check' },
            ],
            tip: 'Need to reset or split leads evenly? Use the "Distribute" button next to Import.',
          },
          {
            id: 'leads-mgr-dates',
            badge: 'Step 3 of 4',
            title: 'Filter Leads by Exact Upload Date',
            whatToDo: 'See which leads came in on which date so fresh uploads get called first.',
            howToDo: [
              'Tap any Upload Date pill (e.g., Today, Yesterday, or calendar picker) below Folders.',
              'Counts update live for the selected folder only.',
            ],
            targetSelector: '[data-tour="crm-leads-dates"]',
            simulationTitle: 'Folder + Date Combo',
            simulationSteps: [
              { label: 'Select Folder', sublabel: 'e.g. Phase 2 Ads', icon: 'folder' },
              { label: 'Pick Date Chip', sublabel: 'e.g. Today (150)', icon: 'calendar', highlight: true },
              { label: 'Clean List', sublabel: 'Zero old clutter', icon: 'sparkles' },
            ],
          },
          {
            id: 'leads-mgr-bulk',
            badge: 'Step 4 of 4',
            title: 'Tick Leads to Assign, Move, or Delete Fast',
            whatToDo: 'Select multiple leads (or Select Page / Select All) to act on hundreds of leads at once.',
            howToDo: [
              'Tick checkboxes next to leads (or the header checkbox to select the batch).',
              'A clean white & blue bar pops up at the bottom of the screen.',
              'Pick a Telecaller -> Assign, Move to Folder, Unassign, or Delete selected leads.',
            ],
            simulationTitle: 'Bulk Action Bar Flow',
            simulationSteps: [
              { label: 'Tick Checkboxes', sublabel: '1 or 500+ leads', icon: 'check' },
              { label: 'Bottom Bar Opens', sublabel: 'White & blue toolbar', icon: 'sliders', highlight: true },
              { label: 'Assign / Move / Delete', sublabel: 'Applied in 1 click', icon: 'sparkles', highlight: true },
            ],
          },
        ],
      };

    case 'overview':
      return {
        pageTitle: 'CRM Overview',
        pageSummary: isTelecaller
          ? 'Your daily agenda: urgent follow-ups and newest assigned leads in one glance.'
          : 'Live snapshot of total leads, follow-ups, team leaderboard, and recent activity.',
        slides: isTelecaller
          ? [
              {
                id: 'crm-ov-tc-1',
                badge: 'Slide 1 of 2',
                title: 'Start With Your Follow-Up Agenda',
                whatToDo: 'Call Overdue & Today follow-ups first so hot buyers never go cold.',
                howToDo: [
                  'Use Today / Overdue / Upcoming filter pills inside Follow-up Agenda.',
                  'Tap Call or WhatsApp beside a lead, then tap the Check icon once done.',
                ],
                simulationTitle: 'Morning Call Routine',
                simulationSteps: [
                  { label: 'Overdue / Today', sublabel: 'See priority calls', icon: 'clock', highlight: true },
                  { label: 'Call / WhatsApp', sublabel: 'Talk to buyer', icon: 'phone' },
                  { label: 'Mark Done', sublabel: 'Checkmark saves log', icon: 'check', highlight: true },
                ],
              },
              {
                id: 'crm-ov-tc-2',
                badge: 'Slide 2 of 2',
                title: 'Jump From My Recent Leads',
                whatToDo: 'See newest leads assigned to you without hunting through folders.',
                howToDo: [
                  'Click any lead card under My Recent Leads to view notes & budget.',
                  'Switch to the Leads or Pipeline tab anytime from the sidebar.',
                ],
                simulationTitle: 'Recent Leads Shortcut',
                simulationSteps: [
                  { label: 'New Assignment', sublabel: 'Shows in Recent Leads', icon: 'users' },
                  { label: 'Tap Lead', sublabel: 'See budget & project', icon: 'clipboard', highlight: true },
                  { label: 'Update Stage', sublabel: 'Keep pipeline accurate', icon: 'target' },
                ],
              },
            ]
          : [
              {
                id: 'crm-ov-mgr-1',
                badge: 'Slide 1 of 2',
                title: 'Track Sales Health & Follow-Ups Together',
                whatToDo: 'Watch total leads, site visits, bookings, and pending team follow-ups on one screen.',
                howToDo: [
                  'Check the Follow-up Agenda filters (Today / Overdue / Upcoming) for urgent calls.',
                  'Click any summary tile or lead row to jump directly into action.',
                ],
                simulationTitle: 'Daily Manager Check',
                simulationSteps: [
                  { label: 'KPI Strip', sublabel: 'Leads & Conversions', icon: 'chart', highlight: true },
                  { label: 'Agenda Alerts', sublabel: 'Catch overdue calls', icon: 'bell' },
                  { label: 'Recent Leads', sublabel: 'Verify fresh uploads', icon: 'users' },
                ],
              },
              {
                id: 'crm-ov-mgr-2',
                badge: 'Slide 2 of 2',
                title: 'Watch Team Leaderboard & Activity Feed',
                whatToDo: 'Spot top-performing telecallers and verify who is actively calling.',
                howToDo: [
                  'Scroll to Sales Executive Performance Leaderboard to see conversions per rep.',
                  'Click Sales Team in the sidebar for detailed login hours & lead actions.',
                ],
                simulationTitle: 'Performance Tracking',
                simulationSteps: [
                  { label: 'Calls & Visits', sublabel: 'Logged by team', icon: 'phone' },
                  { label: 'Leaderboard', sublabel: 'Ranked by wins', icon: 'sparkles', highlight: true },
                  { label: 'Sales Team Tab', sublabel: 'Deep audit logs', icon: 'shield' },
                ],
              },
            ],
      };

    case 'pipeline':
      return {
        pageTitle: 'Sales Pipeline (Kanban)',
        pageSummary: 'Visual board showing every buyer from New Inquiry right up to Booked / Won.',
        slides: [
          {
            id: 'pipe-1',
            badge: 'Slide 1 of 2',
            title: 'Read Stages Left to Right',
            whatToDo: 'Each column shows one stage of your sales funnel and how many buyers are there.',
            howToDo: [
              'Scroll sideways across columns: New Inquiry -> Contacted -> Qualified -> Site Visit -> Negotiation -> Booked / Won.',
              'Each card displays buyer name, budget/project, and assigned telecaller.',
            ],
            simulationTitle: 'Funnel Progression',
            simulationSteps: [
              { label: 'New Inquiry', sublabel: 'Fresh buyer', icon: 'users' },
              { label: 'Site Visit', sublabel: 'Visited project', icon: 'home', highlight: true },
              { label: 'Negotiation', sublabel: 'Price discussion', icon: 'clipboard' },
              { label: 'Booked / Won', sublabel: 'Unit sold!', icon: 'check', highlight: true },
            ],
          },
          {
            id: 'pipe-2',
            badge: 'Slide 2 of 2',
            title: 'Move Buyers Forward in 1 Click',
            whatToDo: 'Advance any lead to the next stage without opening edit forms.',
            howToDo: [
              'Tap the right-arrow (Advance) icon on a card to move it to the next column.',
              'Tap Call or WhatsApp right on the card, or click the card name to log notes.',
            ],
            simulationTitle: 'Quick Stage Advance',
            simulationSteps: [
              { label: 'Tap Card', sublabel: 'View details or call', icon: 'phone' },
              { label: 'Click -> Advance', sublabel: 'Moves to next column', icon: 'sparkles', highlight: true },
              { label: 'Stage Updated', sublabel: 'Saved across reports', icon: 'chart' },
            ],
          },
        ],
      };

    case 'followups':
      return {
        pageTitle: 'Follow-Up Manager',
        pageSummary: 'Your personal reminder queue so every callback and site visit happens on time.',
        slides: [
          {
            id: 'fu-1',
            badge: 'Slide 1 of 2',
            title: 'Filter Urgent vs Upcoming Calls',
            whatToDo: 'Clear Red Overdue calls first, then work through Today’s Follow-ups.',
            howToDo: [
              'Switch tabs at top: All Pending, Today’s Follow-ups, Overdue, Upcoming, or Completed History.',
              'Tap "+ Schedule Follow-up" anytime to add a new reminder for any lead.',
            ],
            simulationTitle: 'Priority Queue',
            simulationSteps: [
              { label: 'Overdue (Red)', sublabel: 'Clear first', icon: 'clock', highlight: true },
              { label: 'Today (Blue)', sublabel: 'Scheduled calls', icon: 'calendar' },
              { label: 'Completed', sublabel: 'Saved history', icon: 'check' },
            ],
          },
          {
            id: 'fu-2',
            badge: 'Slide 2 of 2',
            title: 'Call, Complete & Repeat',
            whatToDo: 'Contact the customer right from the reminder row and tick it finished.',
            howToDo: [
              'Tap Call or WhatsApp icon next to the customer name.',
              'Click the Complete / Check button once finished — add next reminder if needed.',
            ],
            simulationTitle: 'One-Tap Completion',
            simulationSteps: [
              { label: 'Call / WhatsApp', sublabel: 'Direct contact', icon: 'phone' },
              { label: 'Mark Complete', sublabel: 'Moves to History', icon: 'check', highlight: true },
              { label: 'Next Follow-up', sublabel: 'If deal still open', icon: 'plus' },
            ],
          },
        ],
      };

    case 'customers':
      return {
        pageTitle: 'Customers & Won Deals',
        pageSummary: 'Turn booked leads into deals and record every customer installment cleanly.',
        slides: [
          {
            id: 'cust-1',
            badge: 'Slide 1 of 2',
            title: 'Track Every Won Booking & Deal Value',
            whatToDo: 'Keep a clean register of sold units, total deal price, received amount, and pending balance.',
            howToDo: [
              'Click "+ Add Deal" when a customer books a unit (or select a lead).',
              'Each row in Deals Register shows Deal Value, Received, and Balance Due.',
            ],
            simulationTitle: 'Deal Creation Flow',
            simulationSteps: [
              { label: 'Lead Booked', sublabel: 'Agreed on unit', icon: 'target' },
              { label: '+ Add Deal', sublabel: 'Set unit & price', icon: 'plus', highlight: true },
              { label: 'Deals Register', sublabel: 'Shows balance due', icon: 'wallet' },
            ],
          },
          {
            id: 'cust-2',
            badge: 'Slide 2 of 2',
            title: 'Record Installment Payments',
            whatToDo: 'Log booking tokens and milestone installments with reference numbers.',
            howToDo: [
              'Tap the Payment icon beside any customer deal row.',
              'Enter amount, payment mode (UPI/NEFT/Cheque), and transaction ref.',
              'Pending balance updates automatically.',
            ],
            simulationTitle: 'Installment Update',
            simulationSteps: [
              { label: 'Tap Record Payment', sublabel: 'On customer row', icon: 'wallet', highlight: true },
              { label: 'Enter Amount & Ref', sublabel: 'e.g. TXN-4921', icon: 'clipboard' },
              { label: 'Auto Balance', sublabel: 'Due amount drops', icon: 'check', highlight: true },
            ],
          },
        ],
      };

    case 'activities':
      return {
        pageTitle: 'Activities & Tasks',
        pageSummary: 'Log every site visit, client meeting, phone call, and CRM task in chronological order.',
        slides: [
          {
            id: 'act-1',
            badge: 'Slide 1 of 1',
            title: 'Log Site Visits, Meetings & Calls',
            whatToDo: 'Keep complete team proof of every customer meeting and site tour.',
            howToDo: [
              'Use top filter pills: All Activities, Site Visits, Tasks, Meetings, or Calls.',
              'Click "+ Log Activity" to record a completed visit, call note, or upcoming meeting.',
              'Managers can review or remove outdated entries anytime.',
            ],
            simulationTitle: 'Activity Tracking',
            simulationSteps: [
              { label: 'Pick Type', sublabel: 'Site Visit / Meeting / Call', icon: 'clipboard' },
              { label: 'Attach Lead', sublabel: 'Links to buyer history', icon: 'users', highlight: true },
              { label: 'Saved Timeline', sublabel: 'Visible to managers', icon: 'check' },
            ],
          },
        ],
      };

    case 'properties':
      return {
        pageTitle: 'Property & Unit Catalog',
        pageSummary: 'Your live digital brochure: flats, plots, villas, pricing, and instant sharing.',
        slides: [
          {
            id: 'prop-1',
            badge: 'Slide 1 of 1',
            title: 'Browse, Add & Share Property Units',
            whatToDo: 'Keep unit sizes, prices, and availability handy when buyers ask on the phone.',
            howToDo: [
              'Search or browse properties in the catalog grid.',
              isManagerOrBuilder
                ? 'Click "+ Add Property" to list a new unit/tower/plot with price & area.'
                : 'Open any property card to inspect price, configuration, and floor details.',
              'Use the Share button to send property details to interested leads fast.',
            ],
            simulationTitle: 'Instant Unit Lookup',
            simulationSteps: [
              { label: 'Open Catalog', sublabel: 'Prices & sizes', icon: 'home', highlight: true },
              { label: 'Check Availability', sublabel: 'Units ready to sell', icon: 'check' },
              { label: 'Share With Buyer', sublabel: 'Close site visits faster', icon: 'sparkles' },
            ],
          },
        ],
      };

    case 'channel-partners':
      return {
        pageTitle: 'Channel Partners & Brokers',
        pageSummary: 'Onboard real estate brokers, issue unique referral codes, and track commission %.',
        slides: [
          {
            id: 'cp-1',
            badge: 'Slide 1 of 1',
            title: 'Register Partners & Share Referral Codes',
            whatToDo: 'Give each external broker a unique code so you always know who brought which lead.',
            howToDo: [
              'Click "+ Register Partner" and enter partner name, phone, agency, and commission %.',
              'Each partner automatically gets a referral code — click the Copy icon to share on WhatsApp.',
              'Leads brought by that partner can be linked right to them.',
            ],
            simulationTitle: 'Broker Onboarding',
            simulationSteps: [
              { label: 'Register Partner', sublabel: 'Set commission %', icon: 'plus' },
              { label: 'Copy Referral Code', sublabel: '1-click clipboard', icon: 'clipboard', highlight: true },
              { label: 'Track Partner Leads', sublabel: 'Zero commission disputes', icon: 'chart' },
            ],
          },
        ],
      };

    case 'team':
      return {
        pageTitle: 'Sales & CRM Team',
        pageSummary: 'Manage Telecallers, CRM Managers & HR accounts, audit work logs, and change passwords.',
        slides: [
          {
            id: 'team-1',
            badge: 'Slide 1 of 2',
            title: 'Add Members & Filter by Role',
            whatToDo: 'Create logins for Telecallers, CRM Managers, and HR staff in one screen.',
            howToDo: [
              'Use role filter tabs (All, CRM Manager, Telecaller, HR) or search by name/phone.',
              'Click "+ Add Member" to create an account with role & initial password.',
            ],
            simulationTitle: 'Team Setup',
            simulationSteps: [
              { label: 'Pick Role', sublabel: 'Telecaller / Manager / HR', icon: 'shield' },
              { label: '+ Add Member', sublabel: 'Name, email & password', icon: 'plus', highlight: true },
              { label: 'Ready to Login', sublabel: 'Instant role portal', icon: 'check' },
            ],
          },
          {
            id: 'team-2',
            badge: 'Slide 2 of 2',
            title: 'Audit Work Logs, Reset Passwords or Remove',
            whatToDo: 'Click any team member’s Work Log button, reset forgotten passwords, or pause access anytime.',
            howToDo: [
              'Tap the Clock/Log icon to see session hours & actions done on leads.',
              'Tap the Key icon to set a new password for any team member right away.',
              'Tap Reassign Leads, Suspend, or Remove (trash icon — visible on desktop & mobile).',
            ],
            simulationTitle: 'Quick Member Actions',
            simulationSteps: [
              { label: 'Work Log', sublabel: 'Hours & lead updates', icon: 'clock' },
              { label: 'Key Icon', sublabel: 'Change team password', icon: 'shield', highlight: true },
              { label: 'Trash / Suspend', sublabel: 'Pause or remove safely', icon: 'users' },
            ],
          },
        ],
      };

    case 'hrm':
    case 'hrm-employees':
    case 'hrm-attendance':
    case 'hrm-leave':
    case 'hrm-salary':
      return {
        pageTitle:
          tab === 'hrm-attendance'
            ? 'HRM • Attendance'
            : tab === 'hrm-leave'
            ? 'HRM • Leave Management'
            : tab === 'hrm-salary'
            ? 'HRM • Salary & Payroll'
            : 'HRM • Employees & HR Suite',
        pageSummary: 'Manage employees, daily attendance, leave approvals, and monthly salary payouts.',
        slides: [
          {
            id: 'hrm-1',
            badge: 'Slide 1 of 2',
            title: 'Switch Cleanly Between 4 HR Tabs',
            whatToDo: 'Everything HR needs lives in 4 tabs: Employees, Attendance, Leave, and Salary.',
            howToDo: [
              'Employees: Add/update staff profiles, departments, designations & base pay.',
              'Attendance: Mark Present, Absent, Half-day, or Late for any date.',
              'Leave: Review staff leave requests and Approve / Reject in 1 tap.',
              'Salary: Generate monthly payslips calculated from attendance & base pay.',
            ],
            simulationTitle: '4-Step HR Cycle',
            simulationSteps: [
              { label: 'Employees', sublabel: 'Staff & base salary', icon: 'users', highlight: tab === 'hrm-employees' || tab === 'hrm' },
              { label: 'Attendance', sublabel: 'Present / Half-day', icon: 'clock', highlight: tab === 'hrm-attendance' },
              { label: 'Leave', sublabel: 'Approve time off', icon: 'calendar', highlight: tab === 'hrm-leave' },
              { label: 'Salary', sublabel: 'Calculate & pay', icon: 'wallet', highlight: tab === 'hrm-salary' },
            ],
          },
          {
            id: 'hrm-2',
            badge: 'Slide 2 of 2',
            title: 'Keep Summary Cards Fresh',
            whatToDo: 'Watch live headcount, present today, pending leaves, and payroll total at the top.',
            howToDo: [
              'Tap the Refresh button at top-right if another HR member updated records.',
              'HR-only accounts automatically open straight into this clean HRM workspace.',
            ],
            simulationTitle: 'Live HR Sync',
            simulationSteps: [
              { label: 'Summary Cards', sublabel: 'Headcount & today status', icon: 'chart' },
              { label: 'Edit / Approve', sublabel: 'Updates totals immediately', icon: 'check', highlight: true },
            ],
          },
        ],
      };

    case 'reports':
      return {
        pageTitle: 'CRM Reports & Analytics',
        pageSummary: 'See where leads come from, conversion rates per stage, and team performance.',
        slides: [
          {
            id: 'crm-rep-1',
            badge: 'Slide 1 of 1',
            title: 'Spot Best Lead Sources & Team Conversion',
            whatToDo: 'Use real numbers to double down on ad sources that actually book units.',
            howToDo: [
              'Check Source Breakdown (Facebook, Google, Walk-in, Channel Partner) to compare lead quality.',
              'Check Conversion Funnel to see where buyers drop off between New -> Site Visit -> Booked.',
            ],
            simulationTitle: 'Insight to Action',
            simulationSteps: [
              { label: 'Source Chart', sublabel: 'Best ROI channels', icon: 'chart', highlight: true },
              { label: 'Funnel Drop-off', sublabel: 'Spot weak stage', icon: 'target' },
              { label: 'Coach Team', sublabel: 'Fix follow-ups', icon: 'users' },
            ],
          },
        ],
      };

    case 'settings':
      return {
        pageTitle: 'CRM Settings',
        pageSummary: 'Customize lead sources, statuses, and default CRM preferences.',
        slides: [
          {
            id: 'crm-set-1',
            badge: 'Slide 1 of 1',
            title: 'Configure CRM Rules Once',
            whatToDo: 'Tailor dropdown choices and CRM behavior to match how your sales office works.',
            howToDo: [
              'Update custom lead tags, sources, or workspace options on this page.',
              'Save changes — your entire sales team sees the updates automatically.',
            ],
            simulationTitle: 'Workspace Configuration',
            simulationSteps: [
              { label: 'Choose Rule', sublabel: 'Sources / defaults', icon: 'sliders' },
              { label: 'Save Changes', sublabel: 'Applies across team', icon: 'check', highlight: true },
            ],
          },
        ],
      };

    default:
      return {
        pageTitle: 'CRM Workspace',
        pageSummary: 'Manage all buyer leads, follow-ups, deals, and HR in one fast portal.',
        slides: getOverallAppSlides(ctx),
      };
  }
}

export function resolvePageTutorial(
  pathname: string,
  search: string,
  ctx: TutorialUserContext
): PageTutorialBundle {
  const params = new URLSearchParams(search);
  const tab = (params.get('tab') || '').toLowerCase();

  // CRM Routes
  if (pathname.startsWith('/crm')) {
    const resolvedTab = tab || (ctx.isHrOnly ? 'hrm-employees' : 'overview');
    return resolveCrmTutorial(resolvedTab, ctx);
  }

  // Dashboard / Command Center
  if (pathname === '/dashboard' || pathname === '/') {
    return {
      pageTitle: 'Project Command Center',
      pageSummary: 'One-glance health of your active construction site with 1-tap shortcuts to every module.',
      slides: [
        {
          id: 'dash-1',
          badge: 'Slide 1 of 3',
          title: 'Live KPIs That Also Act as Shortcuts',
          whatToDo: 'Check Workers Today, Today’s Spend, and Pending Materials — and tap any box to open it.',
          howToDo: [
            'Top 3 cards show live site counts right now.',
            'Clicking "Workers Today" opens Labour Attendance; "Today’s Spend" opens Finance; "Pending Materials" opens Requests.',
          ],
          targetSelector: '[data-tour="erp-kpis"]',
          simulationTitle: 'Card -> Direct Action',
          simulationSteps: [
            { label: 'Read Live KPI', sublabel: 'Workers / Spend / Stock', icon: 'chart' },
            { label: 'Tap the Card', sublabel: 'No extra menus needed', icon: 'sparkles', highlight: true },
            { label: 'Opens Module', sublabel: 'Take action immediately', icon: 'check' },
          ],
        },
        {
          id: 'dash-2',
          badge: 'Slide 2 of 3',
          title: 'Quick Actions for Fast Daily Entries',
          whatToDo: 'Skip hunting in menus for things site engineers & accountants do every hour.',
          howToDo: [
            'Tap Add Expense, Material Request, Attendance, Daily Progress, Purchase, or Finance.',
            'Want to switch to a different construction site? Click the Project Name in the topbar.',
          ],
          targetSelector: '[data-tour="erp-quick-actions"]',
          simulationTitle: '1-Tap Site Actions',
          simulationSteps: [
            { label: 'Add Expense', sublabel: 'Log site bill', icon: 'wallet', highlight: true },
            { label: 'Material Req', sublabel: 'Ask for cement/steel', icon: 'cart' },
            { label: 'Daily Progress', sublabel: 'Submit today’s DPR', icon: 'clipboard' },
          ],
        },
        {
          id: 'dash-3',
          badge: 'Slide 3 of 3',
          title: 'Switch Sites Anytime From Topbar',
          whatToDo: 'All dashboard metrics belong to whichever project name is shown at the top-left.',
          howToDo: [
            'Tap the active project name in the blue Topbar to swap sites instantly.',
            'All charts, alerts, and quick actions refresh for that project.',
          ],
          targetSelector: '[data-tour="topbar-switcher"]',
          simulationTitle: 'Multi-Site Control',
          simulationSteps: [
            { label: 'Tap Project Name', sublabel: 'Top-left dropdown', icon: 'building', highlight: true },
            { label: 'Select Any Site', sublabel: 'Active / Planning', icon: 'check' },
            { label: 'Fresh Numbers', sublabel: 'Updates entire ERP', icon: 'chart' },
          ],
        },
      ],
    };
  }

  // Projects List
  if (pathname === '/projects') {
    return {
      pageTitle: 'Projects Directory',
      pageSummary: 'Create construction projects, check spend vs quota, and open any project site.',
      slides: [
        {
          id: 'proj-1',
          badge: 'Slide 1 of 2',
          title: 'Browse & Switch Active Projects',
          whatToDo: 'Click any project card to open its full timeline, tasks, milestones, and finances.',
          howToDo: [
            'Each card displays live status (Active, Planning, On Hold, Completed) and spend.',
            'Click "+ New Project" to set up a brand new construction site.',
          ],
          simulationTitle: 'Project Setup',
          simulationSteps: [
            { label: '+ New Project', sublabel: 'Name, city & budget', icon: 'plus', highlight: true },
            { label: 'Open Card', sublabel: 'View details & units', icon: 'building' },
            { label: 'Edit / Manage', sublabel: 'Update status anytime', icon: 'sliders' },
          ],
        },
      ],
    };
  }

  // Project Detail
  if (pathname.startsWith('/projects/')) {
    return {
      pageTitle: 'Project Details',
      pageSummary: 'Deep view of a single project: Overview, Milestones, Sites, Tasks, Finance, Timeline & Units.',
      slides: [
        {
          id: 'proj-det-1',
          badge: 'Slide 1 of 2',
          title: 'Navigate Inside the 7 Project Tabs',
          whatToDo: 'Switch tabs across the top of the project page to manage every detail of this site.',
          howToDo: [
            'Overview shows revenue, spent expenses, and net profit margin.',
            'Milestones, Sites, Tasks, Finance, Timeline & Units keep everything for this site in one place.',
          ],
          simulationTitle: 'Single-Project Cockpit',
          simulationSteps: [
            { label: 'Overview', sublabel: 'Profit & progress', icon: 'chart', highlight: true },
            { label: 'Milestones & Tasks', sublabel: 'Track deadlines', icon: 'clipboard' },
            { label: 'Finance & Units', sublabel: 'Money & inventory', icon: 'wallet' },
          ],
        },
      ],
    };
  }

  // Purchase Workspace
  if (pathname.startsWith('/purchase')) {
    const tabMap: Record<string, { name: string; what: string; steps: string[] }> = {
      boq: {
        name: 'Quantity of Materials (BOQ)',
        what: 'Set estimated quantities needed (Cement, Steel, Sand) so site orders never cross budget.',
        steps: [
          'Click "+ Add Item" or upload BOQ items for this project.',
          'Watch Ordered vs Remaining quantities update as POs get approved.',
        ],
      },
      requests: {
        name: 'Material Requirements',
        what: 'Site engineers ask for needed materials before stock runs out.',
        steps: [
          'Click "+ Material Request" and select item, quantity & required date.',
          'Approved requests convert straight into Purchase Orders.',
        ],
      },
      orders: {
        name: 'Purchase Orders (PO)',
        what: 'Send official POs to vendors with agreed rate and delivery schedule.',
        steps: [
          'Click "+ Create PO", choose Vendor & items, and submit.',
          'Once delivered on site, record it under the Received tab.',
        ],
      },
      received: {
        name: 'Received Deliveries',
        what: 'Verify incoming material trucks against POs and scan supplier challans.',
        steps: [
          'Log received quantity or snap a Delivery Challan photo.',
          'Approved deliveries automatically add into site Inventory stock.',
        ],
      },
      inventory: {
        name: 'Site Inventory Stock',
        what: 'Track real-time material stock left on site and issue stock for daily work.',
        steps: [
          'Check current available stock levels and low-stock highlights.',
          'Record stock consumed/issued so site inventory stays accurate.',
        ],
      },
      vendors: {
        name: 'Vendors Directory',
        what: 'Keep all material suppliers, GST numbers, contact phones, and dues in one list.',
        steps: [
          'Click "+ Add Vendor" to store supplier phone, category & bank details.',
          'Select saved vendors quickly when generating new POs or comparing Quotations.',
        ],
      },
      quotations: {
        name: 'Supplier Quotations',
        what: 'Compare multiple vendor prices side-by-side before locking a Purchase Order.',
        steps: [
          'Add rates quoted by different vendors for the same requirement.',
          'Pick the best rate and convert directly to a PO.',
        ],
      },
    };
    const info = tabMap[tab] || tabMap.boq;

    return {
      pageTitle: `Purchase • ${info.name}`,
      pageSummary: 'End-to-end material flow: Plan BOQ ➔ Request ➔ Order (PO) ➔ Receive Challan ➔ Inventory.',
      slides: [
        {
          id: 'purch-1',
          badge: 'Slide 1 of 2',
          title: `Using This Tab: ${info.name}`,
          whatToDo: info.what,
          howToDo: info.steps,
          simulationTitle: 'Complete Material Flow',
          simulationSteps: [
            { label: 'BOQ Plan', sublabel: 'Set limits', icon: 'clipboard', highlight: tab === 'boq' || !tab },
            { label: 'Requirements', sublabel: 'Site asks', icon: 'plus', highlight: tab === 'requests' },
            { label: 'Orders (PO)', sublabel: 'Send to vendor', icon: 'cart', highlight: tab === 'orders' },
            { label: 'Received & Stock', sublabel: 'Adds to Inventory', icon: 'truck', highlight: tab === 'received' || tab === 'inventory' },
          ],
        },
        {
          id: 'purch-2',
          badge: 'Slide 2 of 2',
          title: 'Switch Tabs & Upload Challans Fast',
          whatToDo: 'All 7 purchase steps sit in the horizontal tab bar at the top.',
          howToDo: [
            'Tap any tab (BOQ, Requirements, Orders, Received, Inventory, Vendors, Quotations).',
            'Everything here is automatically filtered to the active Project selected in Topbar.',
          ],
          simulationTitle: 'Vendor to Inventory Sync',
          simulationSteps: [
            { label: 'Compare Quotes', sublabel: 'Vendors & Quotations', icon: 'file' },
            { label: 'Challan Scan', sublabel: 'Snap delivery slip', icon: 'upload', highlight: true },
            { label: 'Live Inventory', sublabel: 'Auto-updated stock', icon: 'check' },
          ],
        },
      ],
    };
  }

  // Finance Workspace
  if (pathname.startsWith('/finance')) {
    const finTabMap: Record<string, { title: string; what: string; steps: string[] }> = {
      cashbook: {
        title: 'Cashbook Ledger',
        what: 'Track day-by-day Cash In & Cash Out across petty cash and bank transfers.',
        steps: [
          'Add Cash In (received funds) or Cash Out entries with a clear note.',
          'Always see your net running balance at a glance.',
        ],
      },
      expenses: {
        title: 'Site Expenses',
        what: 'Record material, labour, fuel, or contractor expenses with optional receipt photos.',
        steps: [
          'Tap "+ Add Expense" to log amount, category & vendor.',
          'Check approval status if multi-step approvals are active.',
        ],
      },
      invoices: {
        title: 'Invoices',
        what: 'Create and track client billing invoices or vendor bills tied to this project.',
        steps: [
          'Click "+ New Invoice" to prepare itemized bills.',
          'Mark Paid once money clears so Dues stay exact.',
        ],
      },
      quotations: {
        title: 'Finance Quotations',
        what: 'Store formal cost estimates and commercial quotes linked to project works.',
        steps: ['Create or upload estimates and convert accepted quotes cleanly.'],
      },
      budgets: {
        title: 'Project Budgets',
        what: 'Set category budgets (Cement, Steel, Labour, Misc) and prevent surprise overruns.',
        steps: [
          'Compare Planned Budget vs Actual Spent side-by-side.',
          'Spotting red bars early protects project profit margin.',
        ],
      },
      dues: {
        title: 'Pending Dues',
        what: 'See who you still need to pay (Vendors / Contractors) or collect from.',
        steps: [
          'Review overdue balances sorted by due date.',
          'Record partial or full settlement right from the list.',
        ],
      },
    };
    const fin = finTabMap[tab] || finTabMap.cashbook;

    return {
      pageTitle: `Finance • ${fin.title}`,
      pageSummary: 'Complete construction money control: Cashbook, Expenses, Invoices, Budgets & Dues.',
      slides: [
        {
          id: 'fin-1',
          badge: 'Slide 1 of 2',
          title: fin.title,
          whatToDo: fin.what,
          howToDo: fin.steps,
          simulationTitle: 'Finance Tabs Flow',
          simulationSteps: [
            { label: 'Cashbook / Expenses', sublabel: 'Daily money log', icon: 'wallet', highlight: tab === 'cashbook' || tab === 'expenses' || !tab },
            { label: 'Invoices & Quotes', sublabel: 'Billing docs', icon: 'file', highlight: tab === 'invoices' || tab === 'quotations' },
            { label: 'Budgets & Dues', sublabel: 'Control overspend', icon: 'chart', highlight: tab === 'budgets' || tab === 'dues' },
          ],
        },
      ],
    };
  }

  // Operations Workspace
  if (pathname.startsWith('/operations')) {
    const isEquip = tab === 'equipment';
    return {
      pageTitle: isEquip ? 'Operations • Equipment' : 'Operations • Labour Register',
      pageSummary: 'Daily on-site attendance & wages for Mistri/Helpers plus machinery & fuel logs.',
      slides: [
        {
          id: 'ops-1',
          badge: 'Slide 1 of 2',
          title: isEquip ? 'Track Site Machinery & Fuel Usage' : 'Mark Daily Labour Counts in Seconds',
          whatToDo: isEquip
            ? 'Record active equipment hours, rent charges, and diesel/fuel refills.'
            : 'Tap + or - beside Mistri, Carpenter, Helper, Electrician, or Painter counts for today.',
          howToDo: isEquip
            ? [
                'Log equipment working hours and idle status for today.',
                'Add fuel refills so machinery cost stays tracked.',
              ]
            : [
                'Use + / - buttons for Present, Half-Day, and Overtime workers.',
                'Daily wage totals calculate automatically from saved category rates.',
                'Click Save to lock today’s attendance register.',
              ],
          simulationTitle: isEquip ? 'Equipment Daily Log' : '1-Tap Muster Roll',
          simulationSteps: isEquip
            ? [
                { label: 'Select Machine', sublabel: 'JCB / Mixer / Crane', icon: 'truck', highlight: true },
                { label: 'Hours & Fuel', sublabel: 'Log daily run', icon: 'clock' },
                { label: 'Cost Recorded', sublabel: 'Synced to project', icon: 'check' },
              ]
            : [
                { label: 'Pick Trade', sublabel: 'Mistri / Helper', icon: 'users' },
                { label: 'Tap + / -', sublabel: 'Present / Half / OT', icon: 'plus', highlight: true },
                { label: 'Auto Wage Bill', sublabel: 'Zero manual math', icon: 'wallet', highlight: true },
              ],
        },
      ],
    };
  }

  // Progress Workspace
  if (pathname.startsWith('/progress')) {
    return {
      pageTitle:
        tab === 'milestones'
          ? 'Progress • Milestones'
          : tab === 'calendar'
          ? 'Progress • Calendar'
          : 'Progress • Daily Timeline & DPR',
      pageSummary: 'Post Daily Progress Reports (DPR), hit Milestones, and view schedules by month.',
      slides: [
        {
          id: 'prog-1',
          badge: 'Slide 1 of 2',
          title: 'Report Daily Work Once — Update Milestones Automatically',
          whatToDo: 'Switch between Timeline (DPR), Milestones, and Calendar tabs at the top.',
          howToDo: [
            'Timeline: Submit today’s DPR with site photos, summary & % work added.',
            'Milestones: Create project phases (Foundation, Slab, Finishing) & track % done.',
            'Calendar: View planned milestones and DPR activity on a monthly grid.',
          ],
          simulationTitle: 'DPR to Milestone Flow',
          simulationSteps: [
            { label: 'Add DPR', sublabel: 'Photos + work %', icon: 'plus', highlight: true },
            { label: 'Review / Approve', sublabel: 'Updates progress', icon: 'check' },
            { label: 'Milestone Moves', sublabel: 'Visual % bar rises', icon: 'chart', highlight: true },
          ],
        },
      ],
    };
  }

  // Project Intelligence
  if (pathname.startsWith('/project-intelligence')) {
    return {
      pageTitle: 'Project Health & Intelligence',
      pageSummary: 'Smart health score showing whether budget, materials, and timeline are Optimal or at risk.',
      slides: [
        {
          id: 'pi-1',
          badge: 'Slide 1 of 2',
          title: 'Understand Your Score & Alerts',
          whatToDo: 'See a clear 0–100 health score broken down into Finance, Procurement & Schedule.',
          howToDo: [
            'Score 90+ = Optimal (Green), 75+ = Stable (Blue), 60+ = Watch (Amber), <60 = Critical (Red).',
            'Switch between Construction Health and Intelligence tabs at the top.',
            'Tap any alert card to inspect or resolve the root cause.',
          ],
          simulationTitle: 'Early Warning Radar',
          simulationSteps: [
            { label: '3 Pillars Checked', sublabel: 'Budget + Stock + Time', icon: 'chart' },
            { label: 'Health Score', sublabel: 'Optimal / Watch / Critical', icon: 'sparkles', highlight: true },
            { label: 'Take Action', sublabel: 'Fix delays early', icon: 'check' },
          ],
        },
      ],
    };
  }

  // Tasks Ledger
  if (pathname.startsWith('/tasks')) {
    return {
      pageTitle: 'Tasks Ledger',
      pageSummary: 'Assign site & office tasks, set priorities, and click statuses to move them to Done.',
      slides: [
        {
          id: 'tasks-1',
          badge: 'Slide 1 of 1',
          title: 'Create & Complete Tasks Fast',
          whatToDo: 'Keep your project team aligned on who needs to do what and by when.',
          howToDo: [
            'Click "+ Add Task" to assign a task with priority and due date.',
            'Click directly on any task’s status icon to cycle To Do -> In Progress -> Done.',
          ],
          simulationTitle: '1-Click Task Cycle',
          simulationSteps: [
            { label: 'To Do', sublabel: 'Assigned task', icon: 'clipboard' },
            { label: 'In Progress', sublabel: 'Tap status icon', icon: 'clock', highlight: true },
            { label: 'Done', sublabel: 'Completed!', icon: 'check', highlight: true },
          ],
        },
      ],
    };
  }

  // Sub-contractors (Builder view)
  if (pathname.startsWith('/sub-contractors')) {
    return {
      pageTitle: 'Sub-Contractors Workspace',
      pageSummary: 'Assign contractors to sites, review their bills, and track their site tasks.',
      slides: [
        {
          id: 'subc-1',
          badge: 'Slide 1 of 1',
          title: 'Manage Contractor Expenses & Tasks',
          whatToDo: 'Select a contractor on the left to inspect all bills and work assigned on this project.',
          howToDo: [
            'Assign sub-contractors to your project so they get their own login portal.',
            'Use the Expenses tab to Approve/Reject bills submitted by contractors.',
            'Use the Tasks tab to track plastering, painting, electrical, or plumbing jobs.',
          ],
          simulationTitle: 'Builder <-> Contractor Loop',
          simulationSteps: [
            { label: 'Assign to Site', sublabel: 'Contractor gets portal', icon: 'users' },
            { label: 'Submits Bills/Work', sublabel: 'Uploaded with receipts', icon: 'upload' },
            { label: 'Approve / Track', sublabel: 'Tabs on this screen', icon: 'check', highlight: true },
          ],
        },
      ],
    };
  }

  // Subcontractor Portal pages
  if (pathname.startsWith('/subcontractor/dashboard')) {
    return {
      pageTitle: 'Sub-Contractor Dashboard',
      pageSummary: 'Overview of your assigned site, pending/approved expenses, and active work tasks.',
      slides: [
        {
          id: 'sc-dash-1',
          badge: 'Slide 1 of 1',
          title: 'Your Work Summary at a Glance',
          whatToDo: 'Check your project status, total approved money, and pending tasks.',
          howToDo: [
            'Tap Expenses or Tasks shortcuts right on the dashboard to submit updates fast.',
            'Check the Topbar Bell anytime when the builder approves your expenses.',
          ],
          simulationTitle: 'Portal Overview',
          simulationSteps: [
            { label: 'Active Site', sublabel: 'Assigned by builder', icon: 'building' },
            { label: 'Update Tasks', sublabel: 'Show work done', icon: 'check', highlight: true },
            { label: 'Track Payouts', sublabel: 'Approved totals', icon: 'wallet' },
          ],
        },
      ],
    };
  }

  if (pathname.startsWith('/subcontractor/expenses')) {
    return {
      pageTitle: 'My Submitted Expenses',
      pageSummary: 'Submit bills with receipt photos or PDFs and watch builder approval status live.',
      slides: [
        {
          id: 'sc-exp-1',
          badge: 'Slide 1 of 1',
          title: 'Submit Expense With Proof in 30 Seconds',
          whatToDo: 'Log material or labour costs you spent on site so the builder can approve payment.',
          howToDo: [
            'Tap "+ Submit Expense", enter amount (e.g. ₹25,000) and a clear note.',
            'Attach a clear bill photo or PDF so it gets approved without questions.',
            'Watch badge change from Pending -> Approved (or view rejection note if rejected).',
          ],
          simulationTitle: 'Expense Approval Flow',
          simulationSteps: [
            { label: '+ Submit Expense', sublabel: 'Amount + receipt', icon: 'plus', highlight: true },
            { label: 'Builder Reviews', sublabel: 'Sees your PDF/photo', icon: 'file' },
            { label: 'Approved!', sublabel: 'Cleared for payout', icon: 'check', highlight: true },
          ],
        },
      ],
    };
  }

  if (pathname.startsWith('/subcontractor/tasks')) {
    return {
      pageTitle: 'My Assigned Tasks',
      pageSummary: 'See work assigned on your project and mark progress as you finish.',
      slides: [
        {
          id: 'sc-task-1',
          badge: 'Slide 1 of 1',
          title: 'Keep Your Site Tasks Updated',
          whatToDo: 'Show the builder exactly which work packages are In Progress or Done.',
          howToDo: [
            'Tap Edit or the status pill on any task card to update its completion stage.',
            'Use "+ Add Task" if you are logging sub-tasks for your crew.',
          ],
          simulationTitle: 'Task Progress Update',
          simulationSteps: [
            { label: 'Pick Assigned Job', sublabel: 'e.g. Block A Painting', icon: 'clipboard' },
            { label: 'Tap Status / Edit', sublabel: 'Mark In Progress / Done', icon: 'check', highlight: true },
          ],
        },
      ],
    };
  }

  // Documents
  if (pathname.startsWith('/documents')) {
    return {
      pageTitle: 'Project Documents Vault',
      pageSummary: 'Store CAD drawings, permits, RERA papers, and contracts safely for your team.',
      slides: [
        {
          id: 'doc-1',
          badge: 'Slide 1 of 1',
          title: 'Upload & Find Drawings Anytime',
          whatToDo: 'Keep all site blueprints and legal files organized per project instead of lost in WhatsApp chats.',
          howToDo: [
            'Click "Upload Document" to save architectural PDFs, images, or approvals.',
            'Filter or search by document name and download whenever needed on site.',
          ],
          simulationTitle: 'Organized Site Vault',
          simulationSteps: [
            { label: 'Upload File', sublabel: 'Drawings / Permits', icon: 'upload', highlight: true },
            { label: 'Tagged to Project', sublabel: 'Zero lost files', icon: 'folder' },
            { label: 'Team Access', sublabel: 'Download on site', icon: 'check' },
          ],
        },
      ],
    };
  }

  // Users & Access
  if (pathname.startsWith('/users')) {
    return {
      pageTitle: 'Users & Access Control',
      pageSummary: 'Create user accounts, control ERP project + CRM permissions, and reset passwords.',
      slides: [
        {
          id: 'usr-1',
          badge: 'Slide 1 of 2',
          title: 'Create Staff Accounts With Exact Roles',
          whatToDo: 'Add Project Managers, Accountants, Site Supervisors, HR, or Sales reps in one place.',
          howToDo: [
            'Click "+ Create User", fill Name, Email & initial Password.',
            'Assign which Construction Projects they can view and what CRM role they hold.',
          ],
          simulationTitle: 'Permission Control',
          simulationSteps: [
            { label: '+ Create User', sublabel: 'Name & login details', icon: 'plus', highlight: true },
            { label: 'Set ERP & CRM Role', sublabel: 'Exact module access', icon: 'shield' },
            { label: 'Assign Projects', sublabel: 'Restrict to specific sites', icon: 'building' },
          ],
        },
        {
          id: 'usr-2',
          badge: 'Slide 2 of 2',
          title: 'Reset Passwords or Remove Staff Anytime',
          whatToDo: 'Forgot password or someone left the team? Fix access in two clicks.',
          howToDo: [
            'Use the Key icon on any user row/card to set a fresh password.',
            'Use Settings or Delete/Remove (available on both desktop & mobile cards).',
          ],
          simulationTitle: 'Instant Team Updates',
          simulationSteps: [
            { label: 'Key Icon', sublabel: 'Change password', icon: 'shield', highlight: true },
            { label: 'Trash / Remove', sublabel: 'Revoke access safely', icon: 'users' },
          ],
        },
      ],
    };
  }

  // Reports & Milestone Report
  if (pathname.startsWith('/reports') || pathname.startsWith('/milestone-report')) {
    return {
      pageTitle: pathname.startsWith('/milestone-report') ? 'Milestone Progress Report' : 'Monthly PDF Reports',
      pageSummary: 'Generate clean client-ready and management PDF reports in one click.',
      slides: [
        {
          id: 'rep-1',
          badge: 'Slide 1 of 1',
          title: 'Pick Dates & Export Clean PDFs',
          whatToDo: 'No manual Excel stitching — export formatted summaries right from live site data.',
          howToDo: [
            'Select the Project and Date Range you want to summarize.',
            'Click Export / Download PDF to share instantly with partners or clients.',
          ],
          simulationTitle: '1-Click Report Export',
          simulationSteps: [
            { label: 'Pick Date Range', sublabel: 'Weekly or Monthly', icon: 'calendar' },
            { label: 'Click Export PDF', sublabel: 'Auto-formatted report', icon: 'file', highlight: true },
            { label: 'Ready to Share', sublabel: 'WhatsApp or Email', icon: 'check' },
          ],
        },
      ],
    };
  }

  // Approvals
  if (pathname.startsWith('/approvals')) {
    return {
      pageTitle: 'Approval Workflows',
      pageSummary: 'Review pending Expenses, POs, Leaves, and Material Requests waiting for your sign-off.',
      slides: [
        {
          id: 'appv-1',
          badge: 'Slide 1 of 1',
          title: 'Review & Approve Requests Fast',
          whatToDo: 'Keep financial and material control tight without holding up site work.',
          howToDo: [
            'Check pending cards across Expenses, POs, Leaves, Material Requests, or Budgets.',
            'Click Approve or Reject (with a reason) — the requester gets notified immediately.',
            'Admins can also configure who approves next in the approval chain.',
          ],
          simulationTitle: 'Sign-Off Chain',
          simulationSteps: [
            { label: 'Request Raised', sublabel: 'Site / Team asks', icon: 'clipboard' },
            { label: 'Your Review', sublabel: 'Check amount & proof', icon: 'shield', highlight: true },
            { label: 'Approve / Reject', sublabel: 'Notifies staff instantly', icon: 'check' },
          ],
        },
      ],
    };
  }

  // Daily Logs, Leaves, Payroll
  if (pathname.startsWith('/daily-logs')) {
    return {
      pageTitle: 'Site Daily Logs',
      pageSummary: 'Record weather delays, site notes, inspections, and field bottlenecks.',
      slides: [
        {
          id: 'dlog-1',
          badge: 'Slide 1 of 1',
          title: 'Capture Daily Site Events',
          whatToDo: 'Keep a permanent log of rain delays, concrete pours, or safety notes.',
          howToDo: [
            'Click "+ New Log", pick today’s date, and write short field observations.',
          ],
          simulationTitle: 'Field Log Flow',
          simulationSteps: [
            { label: '+ New Log', sublabel: 'Weather & issues', icon: 'plus', highlight: true },
            { label: 'Saved by Date', sublabel: 'Audit trail for claims', icon: 'check' },
          ],
        },
      ],
    };
  }

  if (pathname.startsWith('/leaves')) {
    return {
      pageTitle: 'Leave Management',
      pageSummary: 'Apply for leave or approve/reject leave requests submitted by your team.',
      slides: [
        {
          id: 'lv-1',
          badge: 'Slide 1 of 1',
          title: 'Apply or Review Leave Requests',
          whatToDo: 'Keep leave balances transparent for both staff and managers.',
          howToDo: [
            'Click "+ Apply Leave" to request dates with a short reason.',
            'Managers see Approve / Reject buttons right next to pending team requests.',
          ],
          simulationTitle: 'Leave Request Loop',
          simulationSteps: [
            { label: 'Apply Leave', sublabel: 'Pick dates & reason', icon: 'calendar' },
            { label: 'Manager Review', sublabel: 'Approve / Reject', icon: 'check', highlight: true },
          ],
        },
      ],
    };
  }

  if (pathname.startsWith('/payroll')) {
    return {
      pageTitle: 'Payroll Processing',
      pageSummary: 'Review 6-month salary trends and process month-end team payouts.',
      slides: [
        {
          id: 'pay-1',
          badge: 'Slide 1 of 1',
          title: 'Process Monthly Payroll Smoothly',
          whatToDo: 'Verify staff categories, attendance deductions, and finalize salaries for the selected month.',
          howToDo: [
            'Choose the Month & Year at the top and inspect Category Breakdown.',
            'Verify payout amounts before marking salaries processed.',
          ],
          simulationTitle: 'Month-End Payout',
          simulationSteps: [
            { label: 'Pick Month', sublabel: 'Review trend & split', icon: 'calendar' },
            { label: 'Verify Pay', sublabel: 'Staff & categories', icon: 'wallet', highlight: true },
            { label: 'Processed', sublabel: 'Clean accounts record', icon: 'check' },
          ],
        },
      ],
    };
  }

  // Notifications
  if (pathname.startsWith('/notifications')) {
    return {
      pageTitle: 'Notifications Center',
      pageSummary: 'Every alert sorted neatly by module — click any item to jump right to the action.',
      slides: [
        {
          id: 'notif-1',
          badge: 'Slide 1 of 1',
          title: 'Filter & Jump Straight to What Needs You',
          whatToDo: 'Stop hunting across pages for new leads, follow-ups, expenses, or material requests.',
          howToDo: [
            'Tap category filter pills at top (All, Leads, Follow-ups, Finance, Purchase, etc.).',
            'Click any notification row — it opens that exact page immediately.',
          ],
          simulationTitle: 'Alert-to-Action',
          simulationSteps: [
            { label: 'Filter Category', sublabel: 'Focus on urgent items', icon: 'bell', highlight: true },
            { label: 'Tap Alert', sublabel: 'Navigates automatically', icon: 'sparkles' },
            { label: 'Mark All Read', sublabel: 'Clear bell badge', icon: 'check' },
          ],
        },
      ],
    };
  }

  // Profile & Settings & More
  if (pathname.startsWith('/profile')) {
    return {
      pageTitle: 'My Profile',
      pageSummary: 'Update your personal name, phone, address, workspace info, or send product feedback.',
      slides: [
        {
          id: 'prof-1',
          badge: 'Slide 1 of 1',
          title: 'Keep Your Contact & Account Details Fresh',
          whatToDo: 'Edit your name, city/state, or send feedback directly from your profile.',
          howToDo: [
            'Update fields and tap Save Changes.',
            'Need a password reset for a team member? Admins can reset it in Users or CRM Team.',
          ],
          targetSelector: '[data-tour="topbar-profile"]',
          simulationTitle: 'Account Controls',
          simulationSteps: [
            { label: 'Edit Details', sublabel: 'Name, phone, city', icon: 'users', highlight: true },
            { label: 'Save Profile', sublabel: 'Updated across team', icon: 'check' },
          ],
        },
      ],
    };
  }

  if (pathname.startsWith('/settings')) {
    return {
      pageTitle: 'Workspace Settings',
      pageSummary: 'Manage company details, Indian GST/business configuration, and account safety.',
      slides: [
        {
          id: 'set-1',
          badge: 'Slide 1 of 1',
          title: 'Company Configuration & Preferences',
          whatToDo: 'Set your company’s official name, phone, and GST/business preferences used on invoices & reports.',
          howToDo: [
            'Click Edit beside Company Settings to update business details.',
            'Changes reflect automatically across exported PDFs and invoices.',
          ],
          simulationTitle: 'Business Config',
          simulationSteps: [
            { label: 'Company Details', sublabel: 'Name, GST & phone', icon: 'sliders', highlight: true },
            { label: 'Auto Applied', sublabel: 'Invoices & reports', icon: 'file' },
          ],
        },
      ],
    };
  }

  if (pathname.startsWith('/more')) {
    return {
      pageTitle: 'All Modules Directory',
      pageSummary: 'Quick grid of every ERP tool in one view — great on mobile.',
      slides: [
        {
          id: 'more-1',
          badge: 'Slide 1 of 1',
          title: 'Jump to Any Module in 1 Tap',
          whatToDo: 'When you want Finance, Vendors, Workers, Leaves, Payroll, Documents, or Reports quickly, tap any tile here.',
          howToDo: [
            'Every colorful tile opens that workspace immediately.',
            'Remember: tap the ? button in the topbar on any page for its dedicated tutorial!',
          ],
          simulationTitle: 'Mobile & Quick Grid',
          simulationSteps: [
            { label: 'Tap Any Tile', sublabel: 'Finance / Site / Docs', icon: 'sparkles', highlight: true },
            { label: 'Opens Page', sublabel: 'With ? help ready', icon: 'help' },
          ],
        },
      ],
    };
  }

  // Fallback for any other route
  return {
    pageTitle: 'Workspace Guide',
    pageSummary: 'Step-by-step interactive guide for navigating ApniEstate ERP & CRM.',
    slides: getOverallAppSlides(ctx),
  };
}
