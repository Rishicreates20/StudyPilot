/* @ds-bundle: {"format":4,"namespace":"StudyPilot","components":[{"name":"Button"},{"name":"IconButton"},{"name":"Icon"},{"name":"Illustration"},{"name":"Scene"},{"name":"CountUp"},{"name":"Logo"},{"name":"Panel"},{"name":"Card"},{"name":"Badge"},{"name":"MasteryBadge"},{"name":"Chip"},{"name":"PersonaTag"},{"name":"Starburst"},{"name":"StatCard"},{"name":"Input"},{"name":"SegmentedControl"},{"name":"OptionCard"},{"name":"Dropzone"},{"name":"ProgressBar"},{"name":"ProgressRing"},{"name":"StepProgress"},{"name":"NoticeBanner"},{"name":"EmptyState"},{"name":"Skeleton"},{"name":"Callout"},{"name":"SourceCard"},{"name":"Sheet"},{"name":"MobileNav"},{"name":"TopBar"},{"name":"AppHeader"},{"name":"FocusPill"},{"name":"TopicRow"},{"name":"Roadmap"},{"name":"Flashcard"},{"name":"RatingDock"},{"name":"CodeBlock"},{"name":"PortalFrame"},{"name":"ThemeSwitcher"},{"name":"Switch"},{"name":"Avatar"},{"name":"PasswordInput"},{"name":"SaveBar"},{"name":"Toast"},{"name":"ProfileCard"},{"name":"Footer"},{"name":"MinutesPicker"},{"name":"Confetti"},{"name":"NotificationItem"},{"name":"LanguageSwitcher"},{"name":"InstallPrompt"},{"name":"WebNav"},{"name":"WebHero"},{"name":"FeatureGrid"},{"name":"WebSteps"},{"name":"CtaBand"},{"name":"WebFooter"},{"name":"WebAuthLayout"},{"name":"DesktopShell"},{"name":"SideNav"},{"name":"LessonOutline"},{"name":"ReaderToolbar"},{"name":"KeyTerms"},{"name":"CommentThread"},{"name":"SuggestionList"}]} */
(function () {
  var React = window.React;
  var h = React.createElement;
  var Fragment = React.Fragment;
  var ICONS = {"book-open":[["path",{"d":"M12 7v14"}],["path",{"d":"M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"}]],"map":[["path",{"d":"M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z"}],["path",{"d":"M15 5.764v15"}],["path",{"d":"M9 3.236v15"}]],"layers":[["path",{"d":"m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"}],["path",{"d":"m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"}],["path",{"d":"m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"}]],"library":[["path",{"d":"m16 6 4 14"}],["path",{"d":"M12 6v14"}],["path",{"d":"M8 8v12"}],["path",{"d":"M4 4v16"}]],"chevron-right":[["path",{"d":"m9 18 6-6-6-6"}]],"chevron-left":[["path",{"d":"m15 18-6-6 6-6"}]],"chevron-down":[["path",{"d":"m6 9 6 6 6-6"}]],"x":[["path",{"d":"M18 6 6 18"}],["path",{"d":"m6 6 12 12"}]],"check":[["path",{"d":"M20 6 9 17l-5-5"}]],"plus":[["path",{"d":"M5 12h14"}],["path",{"d":"M12 5v14"}]],"upload":[["path",{"d":"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"}],["polyline",{"points":"17 8 12 3 7 8"}],["line",{"x1":"12","x2":"12","y1":"3","y2":"15"}]],"search":[["circle",{"cx":"11","cy":"11","r":"8"}],["path",{"d":"m21 21-4.3-4.3"}]],"flame":[["path",{"d":"M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"}]],"clock":[["circle",{"cx":"12","cy":"12","r":"10"}],["polyline",{"points":"12 6 12 12 16 14"}]],"sun":[["circle",{"cx":"12","cy":"12","r":"4"}],["path",{"d":"M12 2v2"}],["path",{"d":"M12 20v2"}],["path",{"d":"m4.93 4.93 1.41 1.41"}],["path",{"d":"m17.66 17.66 1.41 1.41"}],["path",{"d":"M2 12h2"}],["path",{"d":"M20 12h2"}],["path",{"d":"m6.34 17.66-1.41 1.41"}],["path",{"d":"m19.07 4.93-1.41 1.41"}]],"moon":[["path",{"d":"M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"}]],"lightbulb":[["path",{"d":"M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"}],["path",{"d":"M9 18h6"}],["path",{"d":"M10 22h4"}]],"file-text":[["path",{"d":"M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"}],["path",{"d":"M14 2v4a2 2 0 0 0 2 2h4"}],["path",{"d":"M10 9H8"}],["path",{"d":"M16 13H8"}],["path",{"d":"M16 17H8"}]],"link":[["path",{"d":"M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"}],["path",{"d":"M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"}]],"target":[["circle",{"cx":"12","cy":"12","r":"10"}],["circle",{"cx":"12","cy":"12","r":"6"}],["circle",{"cx":"12","cy":"12","r":"2"}]],"graduation-cap":[["path",{"d":"M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z"}],["path",{"d":"M22 10v6"}],["path",{"d":"M6 12.5V16a6 3 0 0 0 12 0v-3.5"}]],"rotate-ccw":[["path",{"d":"M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"}],["path",{"d":"M3 3v5h5"}]],"copy":[["rect",{"width":"14","height":"14","x":"8","y":"8","rx":"2","ry":"2"}],["path",{"d":"M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"}]],"chart-column":[["path",{"d":"M3 3v16a2 2 0 0 0 2 2h16"}],["path",{"d":"M18 17V9"}],["path",{"d":"M13 17V5"}],["path",{"d":"M8 17v-3"}]],"pause":[["rect",{"x":"14","y":"4","width":"4","height":"16","rx":"1"}],["rect",{"x":"6","y":"4","width":"4","height":"16","rx":"1"}]],"play":[["polygon",{"points":"6 3 20 12 6 21 6 3"}]],"circle-alert":[["circle",{"cx":"12","cy":"12","r":"10"}],["line",{"x1":"12","x2":"12","y1":"8","y2":"12"}],["line",{"x1":"12","x2":"12.01","y1":"16","y2":"16"}]],"info":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"M12 16v-4"}],["path",{"d":"M12 8h.01"}]],"cloud-off":[["path",{"d":"m2 2 20 20"}],["path",{"d":"M5.782 5.782A7 7 0 0 0 9 19h8.5a4.5 4.5 0 0 0 1.307-.193"}],["path",{"d":"M21.532 16.5A4.5 4.5 0 0 0 17.5 10h-1.79A7.008 7.008 0 0 0 10 5.07"}]],"cloud":[["path",{"d":"M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"}]],"refresh-cw":[["path",{"d":"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"}],["path",{"d":"M21 3v5h-5"}],["path",{"d":"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"}],["path",{"d":"M8 16H3v5"}]],"notebook-pen":[["path",{"d":"M13.4 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7.4"}],["path",{"d":"M2 6h4"}],["path",{"d":"M2 10h4"}],["path",{"d":"M2 14h4"}],["path",{"d":"M2 18h4"}],["path",{"d":"M21.378 5.626a1 1 0 1 0-3.004-3.004l-5.01 5.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z"}]],"house":[["path",{"d":"M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"}],["path",{"d":"M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"}]],"calendar-days":[["path",{"d":"M8 2v4"}],["path",{"d":"M16 2v4"}],["rect",{"width":"18","height":"18","x":"3","y":"4","rx":"2"}],["path",{"d":"M3 10h18"}],["path",{"d":"M8 14h.01"}],["path",{"d":"M12 14h.01"}],["path",{"d":"M16 14h.01"}],["path",{"d":"M8 18h.01"}],["path",{"d":"M12 18h.01"}],["path",{"d":"M16 18h.01"}]],"trophy":[["path",{"d":"M6 9H4.5a2.5 2.5 0 0 1 0-5H6"}],["path",{"d":"M18 9h1.5a2.5 2.5 0 0 0 0-5H18"}],["path",{"d":"M4 22h16"}],["path",{"d":"M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"}],["path",{"d":"M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"}],["path",{"d":"M18 2H6v7a6 6 0 0 0 12 0V2Z"}]],"timer":[["line",{"x1":"10","x2":"14","y1":"2","y2":"2"}],["line",{"x1":"12","x2":"15","y1":"14","y2":"11"}],["circle",{"cx":"12","cy":"14","r":"8"}]],"filter":[["polygon",{"points":"22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"}]],"arrow-right":[["path",{"d":"M5 12h14"}],["path",{"d":"m12 5 7 7-7 7"}]],"monitor":[["rect",{"width":"20","height":"14","x":"2","y":"3","rx":"2"}],["line",{"x1":"8","x2":"16","y1":"21","y2":"21"}],["line",{"x1":"12","x2":"12","y1":"17","y2":"21"}]],"save":[["path",{"d":"M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"}],["path",{"d":"M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"}],["path",{"d":"M7 3v4a1 1 0 0 0 1 1h7"}]],"user":[["path",{"d":"M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"}],["circle",{"cx":"12","cy":"7","r":"4"}]],"mail":[["rect",{"width":"20","height":"16","x":"2","y":"4","rx":"2"}],["path",{"d":"m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"}]],"lock":[["rect",{"width":"18","height":"11","x":"3","y":"11","rx":"2","ry":"2"}],["path",{"d":"M7 11V7a5 5 0 0 1 10 0v4"}]],"eye":[["path",{"d":"M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"}],["circle",{"cx":"12","cy":"12","r":"3"}]],"eye-off":[["path",{"d":"M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"}],["path",{"d":"M14.084 14.158a3 3 0 0 1-4.242-4.242"}],["path",{"d":"M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"}],["path",{"d":"m2 2 20 20"}]],"heart":[["path",{"d":"M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"}]],"log-out":[["path",{"d":"M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"}],["polyline",{"points":"16 17 21 12 16 7"}],["line",{"x1":"21","x2":"9","y1":"12","y2":"12"}]],"bell":[["path",{"d":"M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"}],["path",{"d":"M10.3 21a1.94 1.94 0 0 0 3.4 0"}]],"settings":[["path",{"d":"M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"}],["circle",{"cx":"12","cy":"12","r":"3"}]],"pencil":[["path",{"d":"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"}],["path",{"d":"m15 5 4 4"}]],"shield-check":[["path",{"d":"M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"}],["path",{"d":"m9 12 2 2 4-4"}]],"languages":[["path",{"d":"m5 8 6 6"}],["path",{"d":"m4 14 6-6 2-3"}],["path",{"d":"M2 5h12"}],["path",{"d":"M7 2h1"}],["path",{"d":"m22 22-5-10-5 10"}],["path",{"d":"M14 18h6"}]],"camera":[["path",{"d":"M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"}],["circle",{"cx":"12","cy":"13","r":"3"}]],"circle-check":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"m9 12 2 2 4-4"}]],"globe":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"}],["path",{"d":"M2 12h20"}]],"share":[["path",{"d":"M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"}],["polyline",{"points":"16 6 12 2 8 6"}],["line",{"x1":"12","x2":"12","y1":"2","y2":"15"}]],"smartphone":[["rect",{"width":"14","height":"20","x":"5","y":"2","rx":"2","ry":"2"}],["path",{"d":"M12 18h.01"}]],"download":[["path",{"d":"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"}],["polyline",{"points":"7 10 12 15 17 10"}],["line",{"x1":"12","x2":"12","y1":"15","y2":"3"}]],"square-plus":[["rect",{"width":"18","height":"18","x":"3","y":"3","rx":"2"}],["path",{"d":"M8 12h8"}],["path",{"d":"M12 8v8"}]],"party-popper":[["path",{"d":"M5.8 11.3 2 22l10.7-3.79"}],["path",{"d":"M4 3h.01"}],["path",{"d":"M22 8h.01"}],["path",{"d":"M15 2h.01"}],["path",{"d":"M22 20h.01"}],["path",{"d":"m22 2-2.24.75a2.9 2.9 0 0 0-1.96 3.12c.1.86-.57 1.63-1.45 1.63h-.38c-.86 0-1.6.6-1.76 1.44L14 10"}],["path",{"d":"m22 13-.82-.33c-.86-.34-1.82.2-1.98 1.11c-.11.7-.72 1.22-1.43 1.22H17"}],["path",{"d":"m11 2 .33.82c.34.86-.2 1.82-1.11 1.98C9.52 4.9 9 5.52 9 6.23V7"}],["path",{"d":"M11 13c1.93 1.93 2.83 4.17 2 5-.83.83-3.07-.07-5-2-1.93-1.93-2.83-4.17-2-5 .83-.83 3.07.07 5 2Z"}]],"bell-ring":[["path",{"d":"M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"}],["path",{"d":"M10.3 21a1.94 1.94 0 0 0 3.4 0"}],["path",{"d":"M4 2C2.8 3.7 2 5.7 2 8"}],["path",{"d":"M22 8c0-2.3-.8-4.3-2-6"}]],"sparkles":[["path",{"d":"M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"}],["path",{"d":"M20 3v4"}],["path",{"d":"M22 5h-4"}],["path",{"d":"M4 17v2"}],["path",{"d":"M5 18H3"}]],"menu":[["line",{"x1":"4","x2":"20","y1":"12","y2":"12"}],["line",{"x1":"4","x2":"20","y1":"6","y2":"6"}],["line",{"x1":"4","x2":"20","y1":"18","y2":"18"}]],"arrow-up-right":[["path",{"d":"M7 7h10v10"}],["path",{"d":"M7 17 17 7"}]],"maximize-2":[["polyline",{"points":"15 3 21 3 21 9"}],["polyline",{"points":"9 21 3 21 3 15"}],["line",{"x1":"21","x2":"14","y1":"3","y2":"10"}],["line",{"x1":"3","x2":"10","y1":"21","y2":"14"}]],"minimize-2":[["polyline",{"points":"4 14 10 14 10 20"}],["polyline",{"points":"20 10 14 10 14 4"}],["line",{"x1":"14","x2":"21","y1":"10","y2":"3"}],["line",{"x1":"3","x2":"10","y1":"21","y2":"14"}]],"bookmark":[["path",{"d":"m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"}]],"message-square":[["path",{"d":"M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"}]],"panel-left":[["rect",{"width":"18","height":"18","x":"3","y":"3","rx":"2"}],["path",{"d":"M9 3v18"}]],"panel-right":[["rect",{"width":"18","height":"18","x":"3","y":"3","rx":"2"}],["path",{"d":"M15 3v18"}]],"a-large-small":[["path",{"d":"M21 14h-5"}],["path",{"d":"M16 16v-3.5a2.5 2.5 0 0 1 5 0V16"}],["path",{"d":"M4.5 13h6"}],["path",{"d":"m3 16 4.5-9 4.5 9"}]],"send":[["path",{"d":"M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"}],["path",{"d":"m21.854 2.147-10.94 10.939"}]],"reply":[["polyline",{"points":"9 17 4 12 9 7"}],["path",{"d":"M20 18v-2a4 4 0 0 0-4-4H4"}]],"thumbs-up":[["path",{"d":"M7 10v12"}],["path",{"d":"M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"}]],"list":[["path",{"d":"M3 12h.01"}],["path",{"d":"M3 18h.01"}],["path",{"d":"M3 6h.01"}],["path",{"d":"M8 12h13"}],["path",{"d":"M8 18h13"}],["path",{"d":"M8 6h13"}]],"highlighter":[["path",{"d":"m9 11-6 6v3h9l3-3"}],["path",{"d":"m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"}]],"ellipsis":[["circle",{"cx":"12","cy":"12","r":"1"}],["circle",{"cx":"19","cy":"12","r":"1"}],["circle",{"cx":"5","cy":"12","r":"1"}]],"book-marked":[["path",{"d":"M10 2v8l3-3 3 3V2"}],["path",{"d":"M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20"}]],"list-checks":[["path",{"d":"m3 17 2 2 4-4"}],["path",{"d":"m3 7 2 2 4-4"}],["path",{"d":"M13 6h8"}],["path",{"d":"M13 12h8"}],["path",{"d":"M13 18h8"}]]};

  function cx() {
    var out = [];
    for (var i = 0; i < arguments.length; i++) if (arguments[i]) out.push(arguments[i]);
    return out.join(" ");
  }
  function rest(props, keys) {
    var o = {};
    for (var k in props) if (Object.prototype.hasOwnProperty.call(props, k) && keys.indexOf(k) < 0) o[k] = props[k];
    return o;
  }
  function slug(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-"); }

  /* ---------- Icon (lucide 0.460, ISC) ---------- */
  function Icon(props) {
    var size = props.size || 16;
    var els = ICONS[props.name] || [];
    return h("svg", {
      className: cx("sp-icon", props.className), width: size, height: size, viewBox: "0 0 24 24", fill: "none",
      stroke: "currentColor", strokeWidth: props.strokeWidth || 1.75, strokeLinecap: "round", strokeLinejoin: "round",
      "aria-hidden": props.label ? undefined : true, role: props.label ? "img" : undefined, "aria-label": props.label
    }, els.map(function (e, i) {
      var a = {}; for (var k in e[1]) a[k.replace(/-([a-z])/g, function (_, c) { return c.toUpperCase(); })] = e[1][k];
      a.key = i; return h(e[0], a);
    }));
  }
  Icon.names = Object.keys(ICONS);

  /* ---------- Illustration: original 2D sticker art, 120×120, art-* tokens ---------- */
  var ART = {
    book: '<path class="a-cobalt" d="M14 40V94c16-5 34-5 46 3 12-8 30-8 46-3V40"/>' +
      '<g class="a-page"><path class="a-paper" d="M60 38c-12-8-30-8-42-4v54c12-4 30-4 42 4Z"/>' +
      '<path class="a-sky" d="M60 38c12-8 30-8 42-4v54c-12-4-30-4-42 4Z"/></g>' +
      '<path class="a-none" d="M28 48h22M28 57h22M28 66h16"/>' +
      '<circle class="a-sun a-twinkle" cx="80" cy="55" r="8"/><path class="a-none" d="M70 72h22"/>' +
      '<path class="a-coral" d="M88 31v20l4-4 4 4V30"/>',
    clock: '<path class="a-none" d="M42 96l-8 10M78 96l8 10M48 21q12-8 24 0"/>' +
      '<circle class="a-coral" cx="34" cy="31" r="12"/><circle class="a-coral" cx="86" cy="31" r="12"/>' +
      '<circle class="a-sun" cx="60" cy="64" r="38"/><circle class="a-paper" cx="60" cy="64" r="28"/>' +
      '<path class="a-none" d="M60 40v5M60 83v5M36 64h5M79 64h5"/>' +
      '<path class="a-none a-hour" d="M60 64l11 6"/><path class="a-none a-hand" d="M60 64V46"/>' +
      '<circle class="a-line-fill" cx="60" cy="64" r="3.5"/>',
    cards: '<rect class="a-lilac" x="26" y="26" width="58" height="76" rx="10" transform="rotate(-14 55 64)"/>' +
      '<rect class="a-sage" x="30" y="24" width="58" height="76" rx="10" transform="rotate(-4 59 62)"/>' +
      '<g class="a-card-front"><rect class="a-paper" x="36" y="22" width="58" height="76" rx="10" transform="rotate(7 65 60)"/>' +
      '<path class="a-none" d="M50 44l26 3M48 56l20 2"/>' +
      '<circle class="a-mint" cx="70" cy="80" r="11"/><path class="a-none" d="M65 80l4 4 7-8"/></g>',
    plane: '<path class="a-none a-trail" d="M6 102C22 98 30 86 44 82s16-4 22-10"/>' +
      '<g class="a-fly"><path class="a-paper" d="M30 56l74-32-40 42Z"/>' +
      '<path class="a-sky" d="M64 66l40-42-26 72Z"/><path class="a-cobalt" d="M64 66l-6 18 12-10Z"/></g>',
    trophy: '<path class="a-none" d="M38 32c-15 0-15 22 2 22M82 32c15 0 15 22-2 22"/>' +
      '<path class="a-sun" d="M38 22h44v30c0 14-10 22-22 22s-22-8-22-22Z"/>' +
      '<path class="a-paper a-twinkle" d="M60 34l3.5 7 7.5 1-5.5 5 1.5 7.5-7-3.8-7 3.8 1.5-7.5-5.5-5 7.5-1Z"/>' +
      '<rect class="a-sun" x="54" y="74" width="12" height="12"/><rect class="a-cobalt" x="40" y="86" width="40" height="14" rx="4"/>',
    bulb: '<g class="a-rays"><path class="a-none" d="M60 4v7M24 15l5 5M96 15l-5 5M12 48h7M101 48h7"/></g>' +
      '<path class="a-sun a-glow" d="M60 20c-18 0-28 14-28 28 0 12 8 18 13 26v10h30V74c5-8 13-14 13-26 0-14-10-28-28-28Z"/>' +
      '<path class="a-none" d="M52 62l4-8 4 8 4-8 4 8"/>' +
      '<rect class="a-sage" x="45" y="84" width="30" height="8" rx="3"/><rect class="a-sage" x="47" y="92" width="26" height="8" rx="3"/>' +
      '<path class="a-line-fill" d="M54 100h12l-3 6h-6Z"/>',
    target: '<circle class="a-paper" cx="54" cy="66" r="40"/><circle class="a-coral" cx="54" cy="66" r="29"/>' +
      '<circle class="a-paper" cx="54" cy="66" r="18"/><circle class="a-coral" cx="54" cy="66" r="7"/>' +
      '<g class="a-arrow"><path class="a-none" d="M54 66L98 22"/><path class="a-cobalt" d="M94 26l2-14 10 4-6 4 6 6-12 0Z"/></g>',
    notebook: '<rect class="a-sage" x="22" y="18" width="60" height="84" rx="8"/>' +
      '<rect class="a-paper" x="34" y="30" width="40" height="22" rx="4"/><path class="a-none" d="M40 64h30M40 74h30M40 84h20"/>' +
      '<circle class="a-paper" cx="22" cy="32" r="4"/><circle class="a-paper" cx="22" cy="48" r="4"/><circle class="a-paper" cx="22" cy="64" r="4"/><circle class="a-paper" cx="22" cy="80" r="4"/>' +
      '<g class="a-pencil"><g transform="rotate(28 92 64)"><rect class="a-coral" x="86" y="22" width="12" height="10" rx="3"/>' +
      '<rect class="a-sun" x="86" y="32" width="12" height="52"/><path class="a-paper" d="M86 84h12l-6 14Z"/><path class="a-line-fill" d="M90.3 94h3.4L92 98Z"/></g></g>',
    student: '<circle class="a-sun" cx="60" cy="60" r="56" data-bg=""/>' +
      '<path class="a-cobalt" d="M24 118c0-22 16-32 36-32s36 10 36 32Z"/><rect class="a-skin" x="52" y="72" width="16" height="16"/>' +
      '<circle class="a-skin" cx="60" cy="56" r="24"/>' +
      '<path class="a-line-fill" d="M35 56c-3-22 12-30 26-30 15 0 27 10 24 30-6-8-14-12-22-11-9 1-18 1-28 11Z"/>' +
      '<g class="a-eyes"><circle class="a-line-fill" cx="51" cy="60" r="2.8"/><circle class="a-line-fill" cx="69" cy="60" r="2.8"/></g>' +
      '<path class="a-none" d="M53 68q7 6 14 0"/><circle class="a-coral a-nostroke" cx="45" cy="66" r="3.5"/><circle class="a-coral a-nostroke" cx="75" cy="66" r="3.5"/>',
    mentor: '<circle class="a-lilac" cx="60" cy="60" r="56" data-bg=""/>' +
      '<path class="a-coral" d="M24 118c0-22 16-32 36-32s36 10 36 32Z"/><rect class="a-skin-deep" x="52" y="72" width="16" height="16"/>' +
      '<circle class="a-line-fill" cx="60" cy="24" r="10"/><circle class="a-skin-deep" cx="60" cy="56" r="24"/>' +
      '<path class="a-line-fill" d="M36 54c0-18 10-26 24-26s24 8 24 26c-4-10-14-14-24-14s-20 4-24 14Z"/>' +
      '<g class="a-eyes"><circle class="a-line-fill" cx="51" cy="59" r="2.5"/><circle class="a-line-fill" cx="69" cy="59" r="2.5"/></g>' +
      '<circle class="a-none" cx="51" cy="59" r="7"/><circle class="a-none" cx="69" cy="59" r="7"/><path class="a-none" d="M58 59h4"/>' +
      '<path class="a-none" d="M53 69q7 5 14 0"/>',
    video: '<path class="a-cobalt" d="M50 88h20l4 12H46Z"/><rect class="a-sky" x="14" y="24" width="92" height="64" rx="10"/>' +
      '<path class="a-none" d="M26 78h68"/><circle class="a-sun" cx="46" cy="78" r="4.5"/>' +
      '<g class="a-twinkle"><circle class="a-coral" cx="60" cy="52" r="16"/><path class="a-paper" d="M55 44l14 8-14 8Z"/></g>',
    link: '<g transform="rotate(-40 60 60)"><g class="a-nudge-a"><rect class="a-sun" x="14" y="45" width="52" height="30" rx="15"/><rect class="a-paper" x="25" y="54" width="30" height="12" rx="6"/></g>' +
      '<g class="a-nudge-b"><rect class="a-cobalt" x="54" y="45" width="52" height="30" rx="15"/><rect class="a-paper" x="65" y="54" width="30" height="12" rx="6"/></g></g>',
    assignment: '<rect class="a-cobalt" x="24" y="20" width="68" height="86" rx="10"/><rect class="a-paper" x="32" y="30" width="52" height="68" rx="4"/>' +
      '<rect class="a-sun" x="44" y="13" width="28" height="14" rx="5"/>' +
      '<rect class="a-mint" x="39" y="41" width="10" height="10" rx="2"/><path class="a-none" d="M41.5 46l2 2 3.5-4M55 46h22"/>' +
      '<rect class="a-mint" x="39" y="57" width="10" height="10" rx="2"/><path class="a-none" d="M41.5 62l2 2 3.5-4M55 62h18"/>' +
      '<rect class="a-paper" x="39" y="73" width="10" height="10" rx="2"/><path class="a-none" d="M55 78h14"/>' +
      '<g class="a-twinkle"><circle class="a-coral" cx="92" cy="94" r="13"/><path class="a-none" d="M92 87v7l5 3"/></g>',
    quiz: '<rect class="a-lilac" x="18" y="22" width="76" height="84" rx="12" transform="rotate(-6 56 64)"/><rect class="a-paper" x="26" y="24" width="64" height="76" rx="8"/>' +
      '<path class="a-none" d="M36 38h34"/>' +
      '<circle class="a-paper" cx="41" cy="55" r="5"/><path class="a-none" d="M53 55h26"/>' +
      '<circle class="a-mint" cx="41" cy="70" r="5"/><path class="a-none" d="M53 70h22"/>' +
      '<circle class="a-paper" cx="41" cy="85" r="5"/><path class="a-none" d="M53 85h28"/>' +
      '<g class="a-twinkle"><circle class="a-sun" cx="92" cy="28" r="15"/><path class="a-none" d="M86.5 24.5c0-4 2.5-6.5 5.5-6.5s5.5 2.2 5.5 5.2c0 3.6-5.5 4.3-5.5 8"/><circle class="a-line-fill" cx="92" cy="37" r="1.6"/></g>',
    heart: '<g class="a-beat"><path class="a-coral" d="M60 100C26 78 14 60 14 42c0-14 11-24 24-24 10 0 18 6 22 14 4-8 12-14 22-14 13 0 24 10 24 24 0 18-12 36-46 58Z"/>' +
      '<path class="a-shine" d="M28 44c0-8 5-13 12-13"/></g>' +
      '<g class="a-rays"><path class="a-none" d="M104 10v10M99 15h10M14 84v8M10 88h8"/></g>',
    bell: '<g class="a-ring"><path class="a-sun" d="M60 20c-17 0-27 13-27 31v19l-10 14h74L87 70V51c0-18-10-31-27-31Z"/>' +
      '<circle class="a-coral" cx="60" cy="16" r="5"/><circle class="a-coral" cx="60" cy="93" r="8"/><path class="a-shine" d="M44 50c0-8 4-14 10-16"/></g>' +
      '<g class="a-twinkle"><circle class="a-coral" cx="90" cy="26" r="11"/></g>',
    phone: '<rect class="a-cobalt" x="30" y="8" width="58" height="104" rx="12"/><rect class="a-sky" x="37" y="20" width="44" height="76" rx="5"/>' +
      '<rect class="a-paper" x="47" y="36" width="24" height="24" rx="7"/><path class="a-cobalt" d="M52 48l13-6-5 13-2-5Z"/>' +
      '<path class="a-none" d="M44 72h30M44 82h20M52 104h14"/>' +
      '<g class="a-twinkle"><circle class="a-sun" cx="88" cy="84" r="13"/><path class="a-none" d="M88 78v12M82 84h12"/></g>'
  };
  function Illustration(props) {
    var size = props.size || 96, name = ART[props.name] ? props.name : "book";
    var markup = ART[name];
    if (props.background === false) markup = markup.replace(/<circle[^>]*data-bg=""\/>/, "");
    return h("svg", {
      className: cx("sp-art", "sp-art--" + name, props.animated && "sp-art--animated", props.float && "sp-art--float", props.className),
      width: size, height: size, viewBox: "0 0 120 120",
      style: { "--art-shadow": Math.max(1.5, Math.round(size * 0.025 * 2) / 2) + "px" },
      role: props.label ? "img" : undefined, "aria-label": props.label, "aria-hidden": props.label ? undefined : true,
      dangerouslySetInnerHTML: { __html: markup }
    });
  }
  Illustration.names = Object.keys(ART);

  /* ---------- Scene: wide 2D sticker scenes, 480×320 ---------- */
  function cloud(x, y, s, cls) {
    return '<g class="' + (cls || "a-drift") + '"><path class="a-paper" transform="translate(' + x + ' ' + y + ') scale(' + s + ')" d="M14 52h92a20 20 0 0 0 0-40 28 28 0 0 0-52-8 22 22 0 0 0-40 14 17 17 0 0 0 0 34Z"/></g>';
  }
  function sparkle(x, y, s) {
    return '<g transform="translate(' + x + ' ' + y + ') scale(' + (s || 1) + ')"><path class="a-sun a-twinkle" d="M0-12C1.5-3 3-1.5 12 0 3 1.5 1.5 3 0 12-1.5 3-3 1.5-12 0-3-1.5-1.5-3 0-12Z"/></g>';
  }
  function bookStack(x, y) {
    return '<g transform="translate(' + x + ' ' + y + ')">' +
      '<rect class="a-cobalt" x="0" y="54" width="124" height="28" rx="5"/><path class="a-paper" d="M112 58h8v20h-8Z"/><path class="a-none" d="M14 68h80"/>' +
      '<rect class="a-coral" x="10" y="28" width="104" height="26" rx="5"/><path class="a-paper" d="M102 32h8v18h-8Z"/><path class="a-none" d="M22 41h62"/>' +
      '<rect class="a-lilac" x="4" y="4" width="112" height="24" rx="5"/><path class="a-paper" d="M104 8h8v16h-8Z"/><path class="a-none" d="M16 16h70"/></g>';
  }
  function mug(x, y, cls) {
    return '<g transform="translate(' + x + ' ' + y + ')">' +
      '<g class="a-steam"><path class="a-none" d="M10 -6c-5-7 5-9 0-17M22 -6c-5-7 5-9 0-17"/></g>' +
      '<path class="a-none" d="M32 8c12 0 12 16 0 16"/><rect class="' + (cls || "a-coral") + '" x="0" y="0" width="34" height="32" rx="7"/></g>';
  }
  function plant(x, y) {
    return '<g transform="translate(' + x + ' ' + y + ')">' +
      '<g class="a-sway"><path class="a-sage" d="M24 2C6-4-4-26 6-42c18 8 24 28 18 44Z"/><path class="a-sage" d="M26 2c4-20 22-30 38-22-6 18-22 26-38 22Z"/><path class="a-none" d="M25 2v-30"/></g>' +
      '<path class="a-coral" d="M4 2h44l-6 34H10Z"/><path class="a-none" d="M6 12h40"/></g>';
  }
  var PLANE_NO_TRAIL = function () { return ART.plane.replace(/<path class="a-none a-trail"[^>]*\/>/, "").replace('class="a-fly"', 'class="a-rest"'); };
  var SCENES = {
    home: function () {
      return '<circle class="a-sun a-glow" cx="400" cy="72" r="40"/>' +
        cloud(30, 40, 1) + cloud(300, 120, .75, "a-drift-slow") + cloud(150, 8, .6, "a-drift-slow") +
        '<path class="a-none a-route" d="M70 236C110 200 140 226 176 196"/>' +
        '<ellipse class="a-ground" cx="240" cy="288" rx="210" ry="9"/>' +
        '<rect class="a-sage" x="28" y="262" width="424" height="20" rx="10"/>' +
        '<g transform="translate(40 168) scale(.88)">' + ART.book + '</g>' +
        mug(206, 230) + bookStack(312, 180) +
        '<g transform="translate(160 6) scale(1.45)">' + ART.plane + '</g>' +
        sparkle(120, 140, .9) + sparkle(456, 160, .7) + sparkle(184, 44, .6);
    },
    signin: function () {
      return '<circle class="a-sky" cx="240" cy="150" r="128"/>' +
        cloud(26, 58, .7) + sparkle(446, 140, .8) + sparkle(112, 96, .6) +
        '<ellipse class="a-ground" cx="240" cy="288" rx="210" ry="9"/>' +
        '<rect class="a-sage" x="28" y="262" width="424" height="20" rx="10"/>' +
        plant(64, 226) +
        '<rect class="a-cobalt" x="146" y="112" width="188" height="128" rx="14"/><rect class="a-paper" x="158" y="124" width="164" height="104" rx="7"/>' +
        '<rect class="a-cobalt" x="222" y="138" width="36" height="36" rx="10"/><path class="a-paper" d="M230 157l20-9-7 20-3-7Z"/>' +
        '<rect class="a-sky" x="184" y="184" width="112" height="12" rx="6"/><rect class="a-sun" x="208" y="204" width="64" height="14" rx="7"/>' +
        '<path class="a-lilac" d="M124 240h232l-14 22H138Z"/>' +
        '<g class="a-twinkle"><circle class="a-mint" cx="330" cy="116" r="15"/><path class="a-none" d="M323 116l5 5 9-10"/></g>' +
        mug(376, 230, "a-sun") +
        '<g transform="translate(316 -4) scale(1.05)">' + ART.plane + '</g>';
    },
    signout: function () {
      return '<path class="a-sun a-glow" d="M396 36a38 38 0 1 0 30 62 32 32 0 1 1-30-62Z"/>' +
        sparkle(90, 54, .9) + sparkle(250, 34, .6) + sparkle(330, 120, .7) + sparkle(170, 110, .5) +
        cloud(20, 96, .7, "a-drift-slow") + cloud(330, 150, .6) +
        '<ellipse class="a-ground" cx="240" cy="288" rx="210" ry="9"/>' +
        '<rect class="a-sage" x="28" y="262" width="424" height="20" rx="10"/>' +
        '<g transform="translate(70 150)"><rect class="a-lilac" x="22" y="102" width="40" height="10" rx="4"/><path class="a-none" d="M42 102V58l26-28"/>' +
        '<path class="a-lilac" d="M54 16l44 18-18 22-38-16Z"/></g>' +
        bookStack(180, 180) +
        '<g transform="translate(196 116) rotate(-8 60 60) scale(.95)">' + PLANE_NO_TRAIL() + '</g>' +
        mug(350, 230, "a-cobalt");
    }
  };
  function Scene(props) {
    var name = SCENES[props.name] ? props.name : "home";
    var markup = SCENES[name]();
    var w = props.width || 480;
    return h("svg", {
      className: cx("sp-art", "sp-scene", "sp-scene--" + name, props.animated !== false && "sp-art--animated", props.className),
      viewBox: "0 0 480 320", width: props.fluid === false ? w : undefined,
      style: { "--art-shadow": (props.shadow || 3) + "px", width: props.fluid === false ? undefined : "100%", height: "auto" },
      role: props.label ? "img" : undefined, "aria-label": props.label, "aria-hidden": props.label ? undefined : true,
      dangerouslySetInnerHTML: { __html: markup }
    });
  }
  Scene.names = Object.keys(SCENES);

  /* ---------- CountUp ---------- */
  function reduced() { try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } }
  function CountUp(props) {
    var to = Number(props.value) || 0, dur = props.duration || 900;
    var s = React.useState(reduced() ? to : (props.from || 0));
    React.useEffect(function () {
      if (reduced()) { s[1](to); return; }
      var start = null, from = props.from || 0, raf;
      function step(t) {
        if (start === null) start = t;
        var p = Math.min(1, (t - start) / dur), e = 1 - Math.pow(1 - p, 3);
        s[1](from + (to - from) * e);
        if (p < 1) raf = requestAnimationFrame(step);
      }
      raf = requestAnimationFrame(step);
      return function () { cancelAnimationFrame(raf); };
    }, [to]);
    var d = props.decimals || 0;
    return h("span", { className: cx("sp-count", props.className), "aria-label": (props.prefix || "") + to.toFixed(d) + (props.suffix || "") },
      h("span", { "aria-hidden": true }, (props.prefix || "") + s[0].toFixed(d) + (props.suffix || "")));
  }

  /* ---------- Actions ---------- */
  function Button(props) {
    var variant = props.variant || "primary", size = props.size || "md";
    var iconSize = size === "lg" ? 18 : 16;
    var Tag = props.href ? "a" : "button";
    var p = rest(props, ["variant", "size", "icon", "iconEnd", "fullWidth", "loading", "className", "children"]);
    if (!props.href) p.type = props.type || "button";
    p.className = cx("sp-btn", "sp-btn--" + variant, size !== "md" && "sp-btn--" + size, props.fullWidth && "sp-btn--full", props.className);
    if (props.loading) { p.disabled = true; p["aria-busy"] = true; }
    return h(Tag, p,
      props.loading ? h(Icon, { name: "refresh-cw", size: iconSize, className: "sp-spin" }) : props.icon ? h(Icon, { name: props.icon, size: iconSize }) : null,
      props.children,
      props.iconEnd && !props.loading ? h(Icon, { name: props.iconEnd, size: iconSize }) : null);
  }
  function IconButton(props) {
    var p = rest(props, ["icon", "label", "variant", "size", "className"]);
    p.type = props.type || "button";
    p["aria-label"] = props.label; p.title = props.label;
    p.className = cx("sp-iconbtn", "sp-iconbtn--" + (props.variant || "ghost"), props.size === "sm" && "sp-iconbtn--sm", props.className);
    return h("button", p, h(Icon, { name: props.icon, size: props.size === "sm" ? 16 : 18 }));
  }

  /* ---------- Brand ---------- */
  var LOGO_SIZES = { sm: [24, 20], md: [32, 26], lg: [48, 40] };
  function LogoMark(props) {
    var s = props.size || 32;
    return h("svg", { width: s, height: s, viewBox: "0 0 32 32", fill: "none", "aria-hidden": true, className: "sp-icon" },
      h("rect", { width: 32, height: 32, rx: 9, className: "sp-logo__tile" }),
      h("path", { d: "M7.5 15.2 24.5 7.5 17 24.5l-2.6-6.9-6.9-2.4Z", className: "sp-logo__plane" }),
      h("path", { d: "m14.4 17.6 5.2-5.2", strokeWidth: 1.6, strokeLinecap: "round", className: "sp-logo__crease" }));
  }
  function Logo(props) {
    var sz = LOGO_SIZES[props.size || "md"];
    var inner = [h(LogoMark, { size: sz[0], key: "m" })];
    if (props.wordmark !== false) inner.push(h("span", { key: "w", className: "sp-logo__word", style: { fontSize: sz[1] } }, "StudyPilot"));
    var p = { className: cx("sp-logo", props.className) };
    if (props.wordmark === false) { p.role = "img"; p["aria-label"] = "StudyPilot"; }
    if (props.href) { p.href = props.href; return h("a", p, inner); }
    return h("span", p, inner);
  }
  Logo.Mark = LogoMark;

  /* ---------- Surfaces ---------- */
  function Panel(props) {
    var Tag = props.as || "section";
    var p = rest(props, ["tone", "title", "eyebrow", "description", "actions", "as", "className", "children", "headingLevel"]);
    p.className = cx("sp-panel", "sp-panel--" + (props.tone || "sage"), props.className);
    var hasHead = props.title || props.eyebrow || props.actions;
    return h(Tag, p,
      hasHead ? h("div", { className: "sp-panel__head" },
        h("div", null,
          props.eyebrow ? h("p", { className: "sp-panel__eyebrow" }, props.eyebrow) : null,
          props.title ? h("h" + (props.headingLevel || 2), { className: "sp-panel__title" }, props.title) : null,
          props.description ? h("p", { className: "sp-panel__desc" }, props.description) : null),
        props.actions || null) : null,
      props.children);
  }
  function Card(props) {
    var Tag = props.as || "div";
    var p = rest(props, ["surface", "padding", "as", "className", "children"]);
    p.className = cx("sp-card", props.surface && props.surface !== "flat" && "sp-card--" + props.surface, props.padding === "sm" && "sp-card--sm", props.className);
    return h(Tag, p, props.children);
  }

  /* ---------- Display ---------- */
  function Badge(props) {
    var p = rest(props, ["tone", "icon", "className", "children"]);
    p.className = cx("sp-badge", "sp-badge--" + (props.tone || "neutral"), props.className);
    return h("span", p, props.icon ? h(Icon, { name: props.icon, size: 14 }) : null, props.children);
  }
  function masteryBand(score) {
    if (score == null || score <= 0) return "not-assessed";
    if (score >= 85) return "mastered";
    if (score >= 70) return "competent";
    return "developing";
  }
  var BAND = {
    "mastered": ["Mastered", "trophy"], "competent": ["Competent", "check"],
    "developing": ["Developing", "target"], "not-assessed": ["Not assessed", "circle-alert"]
  };
  function MasteryBadge(props) {
    var band = props.band || masteryBand(props.score);
    var label = BAND[band][0] + (props.score > 0 && props.showScore !== false ? " · " + Math.round(props.score) + "%" : "");
    return h(Badge, { tone: band, icon: BAND[band][1], className: props.className }, label);
  }
  MasteryBadge.band = masteryBand;
  function Chip(props) {
    var p = rest(props, ["selected", "icon", "className", "children"]);
    p.type = "button"; p["aria-pressed"] = !!props.selected;
    p.className = cx("sp-chip", props.className);
    return h("button", p, props.icon ? h(Icon, { name: props.icon, size: 16 }) : null, props.children);
  }
  function PersonaTag(props) {
    var ptr = props.pointer || "none";
    return h("span", { className: cx("sp-persona", "sp-persona--" + (props.tone || "lilac"), props.className) },
      ptr !== "none" ? h("svg", { className: "sp-persona__ptr sp-persona__ptr--" + ptr, viewBox: "0 0 18 18", "aria-hidden": true },
        h("path", { d: "M17 1 2 6.5l6.2 2.2L10.5 15Z" })) : null,
      props.children);
  }
  function burstPath(n, outer, inner) {
    var d = "", c = 50;
    for (var i = 0; i < n * 2; i++) {
      var r = i % 2 ? inner : outer, a = Math.PI * i / n - Math.PI / 2;
      d += (i ? "L" : "M") + (c + r * Math.cos(a)).toFixed(2) + " " + (c + r * Math.sin(a)).toFixed(2);
    }
    return d + "Z";
  }
  var BURST = burstPath(12, 46, 38);
  function Starburst(props) {
    var s = props.size || 64;
    return h("span", { className: cx("sp-burst", "sp-burst--" + (props.tone || "lilac"), props.className), style: { width: s, height: s } },
      h("svg", { className: "sp-burst__shape", viewBox: "0 0 100 100", "aria-hidden": true }, h("path", { d: BURST })),
      h("span", { className: "sp-burst__inner", style: { fontSize: Math.round(s * 0.3) } },
        props.icon ? h(Icon, { name: props.icon, size: Math.round(s * 0.4), label: props.label }) : props.children));
  }
  function StatCard(props) {
    return h("div", { className: cx("sp-stat", props.className) },
      props.illustration ? h(Illustration, { name: props.illustration, size: props.size || 64, animated: props.animated, background: false }) : h(Starburst, { tone: props.tone || "lilac", icon: props.icon, size: props.size || 64 }),
      h("div", null, h("p", { className: "sp-stat__value" }, props.value), h("p", { className: "sp-stat__label" }, props.label)));
  }

  /* ---------- Forms ---------- */
  var uid = 0;
  function useId(given) {
    var r = React.useRef(given);
    if (!r.current) r.current = "sp-" + (++uid);
    return r.current;
  }
  function Input(props) {
    var id = useId(props.id);
    var p = rest(props, ["label", "hint", "error", "icon", "className", "id", "multiline"]);
    if (props.multiline && !p.rows) p.rows = 5;
    p.id = id;
    var desc = props.error ? id + "-err" : props.hint ? id + "-hint" : undefined;
    if (desc) p["aria-describedby"] = desc;
    if (props.error) p["aria-invalid"] = true;
    return h("div", { className: cx("sp-field", props.className) },
      props.label ? h("label", { className: "sp-field__label", htmlFor: id }, props.label) : null,
      h("div", { className: cx("sp-input", props.multiline && "sp-input--multi"), "data-invalid": props.error ? "true" : undefined },
        props.icon ? h(Icon, { name: props.icon, size: 18 }) : null, h(props.multiline ? "textarea" : "input", p)),
      props.error ? h("span", { className: "sp-field__error", id: id + "-err" }, h(Icon, { name: "circle-alert", size: 14 }), props.error)
        : props.hint ? h("span", { className: "sp-field__hint", id: id + "-hint" }, props.hint) : null);
  }
  function SegmentedControl(props) {
    var opts = props.options || [];
    var s = React.useState(props.defaultValue || (opts[0] && (opts[0].value || opts[0])));
    var value = props.value !== undefined ? props.value : s[0];
    return h("div", { className: cx("sp-seg", props.fullWidth && "sp-seg--full", props.className), role: "group", "aria-label": props.label },
      opts.map(function (o) {
        var v = o.value || o, l = o.label || o;
        return h("button", { key: v, type: "button", "aria-pressed": v === value, onClick: function () { s[1](v); props.onChange && props.onChange(v); } }, l);
      }));
  }
  function OptionCard(props) {
    var state = props.state || "idle";
    var p = rest(props, ["letter", "state", "className", "children"]);
    p.type = "button"; p.className = cx("sp-option", props.className);
    if (state === "selected") p["aria-pressed"] = true;
    else p["data-state"] = state;
    if (state === "correct" || state === "incorrect") p["aria-disabled"] = true;
    var mark = state === "correct" ? h(Icon, { name: "check", size: 20, label: "Correct" })
      : state === "incorrect" ? h(Icon, { name: "x", size: 20, label: "Incorrect" }) : null;
    return h("button", p, h("span", { className: "sp-option__key", "aria-hidden": true }, props.letter), h("span", { className: "sp-option__text" }, props.children), mark);
  }
  function Dropzone(props) {
    return h("div", { className: cx("sp-drop", props.className) },
      h(Starburst, { tone: "lilac", icon: "file-text", size: 64 }),
      props.file ? h("span", { className: "sp-filepill" }, h(Icon, { name: "file-text", size: 14 }), props.file) : null,
      h("p", { style: { margin: 0 } }, props.title || "Drag your files here to start uploading"),
      h("button", { type: "button", className: "sp-drop__browse sp-focus", onClick: props.onBrowse }, props.browseLabel || "Browse files"),
      props.hint ? h("p", { className: "sp-field__hint", style: { margin: 0 } }, props.hint) : null);
  }

  /* ---------- Progress ---------- */
  function clamp(v) { return Math.max(0, Math.min(100, v || 0)); }
  function ProgressBar(props) {
    var v = clamp(props.value);
    return h("div", { className: cx("sp-bar", props.className) },
      props.label || props.showValue !== false ? h("div", { className: "sp-bar__row" },
        h("span", { className: "sp-bar__label" }, props.label), props.showValue !== false ? h("span", { className: "sp-bar__value" }, Math.round(v) + "%") : null) : null,
      h("div", { className: cx("sp-bar__track", props.thin && "sp-bar__track--thin"), role: "progressbar", "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": Math.round(v), "aria-label": props.label || props["aria-label"] },
        h("span", { className: cx("sp-bar__fill", props.tone && "sp-fill--" + props.tone), style: { width: v + "%" } })));
  }
  function ProgressRing(props) {
    var target = clamp(props.value);
    var ms = React.useState(props.animateOnMount === false ? target : 0);
    React.useEffect(function () { var t = setTimeout(function () { ms[1](target); }, 60); return function () { clearTimeout(t); }; }, [target]);
    var size = props.size || 96, sw = props.stroke || Math.max(6, Math.round(size / 10)), r = (size - sw) / 2, C = 2 * Math.PI * r, v = target, shown = ms[0];
    var tone = props.tone === "auto" ? masteryBand(v) : props.tone;
    return h("div", { className: cx("sp-ring", props.className), style: { width: size, height: size }, role: "progressbar", "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": Math.round(v), "aria-label": props.label || "Progress" },
      h("svg", { width: size, height: size, viewBox: "0 0 " + size + " " + size, "aria-hidden": true },
        h("circle", { cx: size / 2, cy: size / 2, r: r, fill: "none", strokeWidth: sw, className: "sp-ring__track" }),
        h("circle", { cx: size / 2, cy: size / 2, r: r, fill: "none", strokeWidth: sw, strokeLinecap: "round", strokeDasharray: C, strokeDashoffset: C * (1 - shown / 100), className: cx("sp-ring__fill", tone && tone !== "primary" && "sp-ring__fill--" + tone) })),
      h("span", { className: "sp-ring__label", style: { fontSize: Math.round(size * 0.26) } }, props.children != null ? props.children : Math.round(v) + "%",
        props.sublabel ? h("span", { className: "sp-ring__sub" }, props.sublabel) : null));
  }
  function StepProgress(props) {
    var n = props.steps || 3, cur = props.current || 1, out = [];
    for (var i = 1; i <= n; i++) out.push(h("span", { key: i, "data-done": i < cur ? "true" : undefined, "data-current": i === cur ? "true" : undefined }));
    return h("div", { className: cx("sp-steps", props.className), role: "progressbar", "aria-valuemin": 1, "aria-valuemax": n, "aria-valuenow": cur, "aria-label": props.label || ("Question " + cur + " of " + n) }, out);
  }

  /* ---------- Feedback ---------- */
  var NOTICE_ICON = { info: "info", success: "check", offline: "cloud-off", error: "circle-alert" };
  function NoticeBanner(props) {
    var tone = props.tone || "info";
    return h("div", { className: cx("sp-notice", "sp-notice--" + tone, props.className), role: tone === "error" ? "alert" : "status" },
      h(Icon, { name: props.icon || NOTICE_ICON[tone], size: 18 }),
      h("div", { className: "sp-notice__body" }, props.title ? h("strong", { className: "sp-notice__title" }, props.title) : null, props.children),
      props.onDismiss ? h(IconButton, { icon: "x", label: "Dismiss", size: "sm", className: "sp-notice__close", onClick: props.onDismiss }) : null);
  }
  var EMPTY = {
    notes: { illustration: "notebook", title: "No notes yet", description: "Save your class notes here — upload a file or paste the text.", actionLabel: "Add notes", actionIcon: "plus" },
    quizzes: { illustration: "quiz", title: "No quizzes yet", description: "Finish a lesson to unlock its quiz: three questions, about two minutes.", actionLabel: "Continue lesson", actionIconEnd: "chevron-right", actionVariant: "sun" },
    sources: { illustration: "video", title: "No videos or links yet", description: "Save a video lesson or an article you want to study from, so it's here when you need it.", actionLabel: "Add a link", actionIcon: "link" },
    assignments: { illustration: "assignment", title: "No assignments yet", description: "Add homework or a worksheet with its due date, so you can see what's coming up.", actionLabel: "Upload assignment", actionIcon: "upload" }
  };
  function EmptyState(props) {
    var k = EMPTY[props.kind] || {};
    var art = props.illustration || k.illustration;
    var action = props.action;
    if (action === undefined && (props.onAction || props.actionLabel || k.actionLabel) && props.kind)
      action = h(Button, { variant: k.actionVariant || "primary", icon: k.actionIcon, iconEnd: k.actionIconEnd, onClick: props.onAction }, props.actionLabel || k.actionLabel);
    return h("div", { className: cx("sp-empty", props.className) },
      art ? h(Illustration, { name: art, size: props.size || 104, animated: props.animated !== false, float: props.animated !== false })
        : h(Starburst, { tone: props.tone || "sun", icon: props.icon || "book-open", size: 88 }),
      h("h3", { className: "sp-empty__title" }, props.title || k.title),
      (props.description || k.description) ? h("p", { className: "sp-empty__desc" }, props.description || k.description) : null,
      action || null);
  }
  EmptyState.kinds = EMPTY;
  function Skeleton(props) {
    return h("span", { className: cx("sp-skel", props.className), "aria-hidden": true, style: { width: props.width || "100%", height: props.height || 16, borderRadius: props.radius } });
  }
  var CALLOUT = { objective: ["target", "What you'll learn"], mistake: ["circle-alert", "Common mistakes"], tip: ["lightbulb", "Worked example"] };
  function Callout(props) {
    var t = CALLOUT[props.tone || "objective"];
    return h("aside", { className: cx("sp-callout", "sp-callout--" + (props.tone || "objective"), props.className) },
      h("div", { className: "sp-callout__head" }, h(Icon, { name: props.icon || t[0], size: 18 }), props.title || t[1]),
      props.children);
  }

  var SOURCE = {
    note: ["Notes", "notebook", "note"], quiz: ["Quiz", "quiz", "quiz"], video: ["Video", "video", "video"],
    link: ["Link", "link", "link"], assignment: ["Assignment", "assignment", "assignment"]
  };
  var STATUS = {
    ready: ["mastered", "check", "Ready"], processing: ["neutral", "refresh-cw", "Reading…"], failed: ["danger", "circle-alert", "Couldn't read"],
    due: ["developing", "calendar-days", "Due"], overdue: ["danger", "circle-alert", "Overdue"], done: ["mastered", "check", "Submitted"],
    new: ["primary", null, "New"]
  };
  function SourceCard(props) {
    var t = SOURCE[props.type] || SOURCE.note;
    if (props.placeholder) {
      return h("div", { className: cx("sp-source", props.className), "aria-busy": true },
        h("span", { className: "sp-source__thumb sp-source__thumb--" + t[2] }, h(Illustration, { name: t[1], size: 44, background: false })),
        h("div", { className: "sp-source__main", style: { display: "grid", gap: 8 } }, h(Skeleton, { width: "40%", height: 10 }), h(Skeleton, { width: "75%", height: 14 }), h(Skeleton, { width: "55%", height: 10 })));
    }
    var st = props.status ? STATUS[props.status] : null;
    var stLabel = props.statusLabel || (st ? st[2] : null);
    var Tag = props.href ? "a" : props.onClick ? "button" : "div";
    var p = { className: cx("sp-source", (props.href || props.onClick) && "sp-source--action", props.className) };
    if (props.href) p.href = props.href; if (props.onClick) { p.onClick = props.onClick; p.type = "button"; }
    return h(Tag, p,
      h("span", { className: "sp-source__thumb sp-source__thumb--" + t[2], "aria-hidden": true },
        h(Illustration, { name: t[1], size: 44, background: false }),
        props.type === "video" && props.duration ? h("span", { className: "sp-source__dur" }, props.duration) : null),
      h("span", { className: "sp-source__main" },
        h("span", { className: "sp-source__kind" }, props.kindLabel || t[0], props.meta ? " · " + props.meta : ""),
        h("span", { className: "sp-source__title" }, props.title),
        props.detail ? h("span", { className: "sp-source__detail" }, props.detail) : null),
      st || props.action ? h("span", { className: "sp-source__side" },
        st ? h("span", { className: "sp-badge sp-badge--" + st[0] }, st[1] ? h(Icon, { name: st[1], size: 14, className: props.status === "processing" ? "sp-spin" : null }) : null, stLabel) : null,
        props.action || null) : null);
  }

  /* ---------- Theme ---------- */
  var THEME_KEY = "studypilot-theme";
  function systemTheme() { try { return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"; } catch (e) { return "light"; } }
  function applyTheme(mode) {
    var t = mode === "system" ? systemTheme() : mode;
    var el = document.documentElement;
    el.setAttribute("data-theme", t);
    el.style.colorScheme = t;
    return t;
  }
  function readTheme(key) { try { return window.localStorage.getItem(key || THEME_KEY) || "system"; } catch (e) { return "system"; } }
  function ThemeSwitcher(props) {
    var key = props.storageKey === undefined ? THEME_KEY : props.storageKey;
    var s = React.useState(props.defaultValue || (key ? readTheme(key) : "system"));
    var mode = props.value !== undefined ? props.value : s[0];
    React.useEffect(function () {
      if (props.apply !== false) applyTheme(mode);
      if (mode !== "system" || props.apply === false) return;
      var mq; try { mq = window.matchMedia("(prefers-color-scheme: dark)"); } catch (e) { return; }
      var f = function () { applyTheme("system"); };
      mq.addEventListener ? mq.addEventListener("change", f) : mq.addListener(f);
      return function () { mq.removeEventListener ? mq.removeEventListener("change", f) : mq.removeListener(f); };
    }, [mode]);
    function pick(m) {
      s[1](m);
      if (key) { try { window.localStorage.setItem(key, m); } catch (e) {} }
      props.onChange && props.onChange(m);
    }
    var opts = [["light", "sun", "Light"], ["dark", "moon", "Dark"], ["system", "monitor", "System"]];
    return h("div", { className: cx("sp-seg", "sp-theme", props.fullWidth && "sp-seg--full", props.compact && "sp-theme--compact", props.className), role: "radiogroup", "aria-label": props.label || "Appearance" },
      opts.map(function (o) {
        return h("button", { key: o[0], type: "button", role: "radio", "aria-checked": mode === o[0], "aria-pressed": mode === o[0], "aria-label": props.compact ? o[2] : undefined, title: o[2], onClick: function () { pick(o[0]); } },
          h(Icon, { name: o[1], size: 16 }), props.compact ? null : o[2]);
      }));
  }
  ThemeSwitcher.apply = applyTheme;
  ThemeSwitcher.read = readTheme;

  /* ---------- Switch ---------- */
  function Switch(props) {
    var id = useId(props.id);
    var s = React.useState(!!props.defaultChecked);
    var on = props.checked !== undefined ? props.checked : s[0];
    function toggle() { s[1](!on); props.onChange && props.onChange(!on); }
    return h("div", { className: cx("sp-switchrow", props.className) },
      h("span", { className: "sp-switchrow__text" },
        h("label", { htmlFor: id, className: "sp-switchrow__label" }, props.label),
        props.description ? h("span", { className: "sp-switchrow__desc", id: id + "-d" }, props.description) : null),
      h("button", { id: id, type: "button", role: "switch", "aria-checked": on, "aria-describedby": props.description ? id + "-d" : undefined, disabled: props.disabled, className: "sp-switch", onClick: toggle },
        h("span", { className: "sp-switch__thumb" }, on ? h(Icon, { name: "check", size: 12, strokeWidth: 3 }) : null)));
  }

  /* ---------- Avatar ---------- */
  function Avatar(props) {
    var size = props.size || 48;
    var initials = (props.name || "").split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w[0]; }).join("").toUpperCase();
    return h("span", { className: cx("sp-avatar", "sp-avatar--" + (props.tone || "lilac"), props.className), style: { width: size, height: size, fontSize: Math.round(size * 0.46) }, role: "img", "aria-label": props.name || "Avatar" },
      props.illustration ? h(Illustration, { name: props.illustration, size: size }) : h("span", { "aria-hidden": true }, initials || "?"),
      props.onEdit ? h("button", { type: "button", className: "sp-avatar__edit sp-focus", "aria-label": "Change photo", onClick: props.onEdit }, h(Icon, { name: "camera", size: 14 })) : null,
      props.status ? h("span", { className: "sp-avatar__status", "aria-hidden": true }) : null);
  }

  /* ---------- PasswordInput ---------- */
  function PasswordInput(props) {
    var s = React.useState(false);
    var id = useId(props.id);
    var p = rest(props, ["label", "hint", "error", "className", "id", "strength"]);
    p.id = id; p.type = s[0] ? "text" : "password";
    if (!p.autoComplete) p.autoComplete = "current-password";
    var desc = props.error ? id + "-err" : props.hint ? id + "-hint" : undefined;
    if (desc) p["aria-describedby"] = desc;
    if (props.error) p["aria-invalid"] = true;
    var st = props.strength;
    return h("div", { className: cx("sp-field", props.className) },
      props.label ? h("label", { className: "sp-field__label", htmlFor: id }, props.label) : null,
      h("div", { className: "sp-input", "data-invalid": props.error ? "true" : undefined },
        h(Icon, { name: "lock", size: 18 }), h("input", p),
        h("button", { type: "button", className: "sp-input__reveal sp-focus", "aria-label": s[0] ? "Hide password" : "Show password", "aria-pressed": s[0], onClick: function () { s[1](!s[0]); } }, h(Icon, { name: s[0] ? "eye-off" : "eye", size: 18 }))),
      st != null ? h("div", { className: "sp-strength", "data-level": st },
        h("span", null), h("span", null), h("span", null),
        h("em", null, ["Too short", "Weak", "Okay", "Strong"][st] || "")) : null,
      props.error ? h("span", { className: "sp-field__error", id: id + "-err" }, h(Icon, { name: "circle-alert", size: 14 }), props.error)
        : props.hint ? h("span", { className: "sp-field__hint", id: id + "-hint" }, props.hint) : null);
  }

  /* ---------- Save ---------- */
  function SaveBar(props) {
    var state = props.state || "dirty";
    if (state === "idle") return null;
    var msg = state === "saving" ? "Saving…" : state === "saved" ? "All changes saved" : state === "error" ? "Couldn't save. Check your connection." : (props.message || "You have unsaved changes");
    return h("div", { className: cx("sp-savebar", "sp-savebar--" + state, props.className), role: state === "error" ? "alert" : "status" },
      h(Icon, { name: state === "saved" ? "circle-check" : state === "error" ? "circle-alert" : state === "saving" ? "refresh-cw" : "save", size: 18, className: state === "saving" ? "sp-spin" : null }),
      h("span", { className: "sp-savebar__msg" }, msg),
      state === "dirty" || state === "error" ? h("span", { className: "sp-savebar__actions" },
        props.onDiscard ? h(Button, { variant: "ghost", size: "sm", onClick: props.onDiscard }, "Discard") : null,
        h(Button, { size: "sm", icon: "save", onClick: props.onSave }, state === "error" ? "Try again" : (props.saveLabel || "Save changes"))) : null);
  }
  function Toast(props) {
    var tone = props.tone || "success";
    return h("div", { className: cx("sp-toast", "sp-toast--" + tone, props.className), role: tone === "error" ? "alert" : "status" },
      h(Icon, { name: props.icon || (tone === "error" ? "circle-alert" : tone === "info" ? "info" : "circle-check"), size: 18 }),
      h("span", { style: { flex: 1 } }, props.children),
      props.actionLabel ? h("button", { type: "button", className: "sp-toast__action sp-focus", onClick: props.onAction }, props.actionLabel) : null);
  }

  /* ---------- ProfileCard ---------- */
  function ProfileCard(props) {
    var u = props.user || {};
    return h("section", { className: cx("sp-profile", props.className), "aria-label": "Profile" },
      h("div", { className: "sp-profile__head" },
        h(Avatar, { name: u.name, illustration: u.avatar, size: 72, onEdit: props.onEditPhoto }),
        h("div", { style: { minWidth: 0, flex: 1 } },
          h("h2", { className: "sp-profile__name" }, u.name),
          u.email ? h("p", { className: "sp-profile__meta" }, u.email) : null,
          h("div", { className: "sp-profile__tags" },
            u.role ? h(Badge, { tone: "primary", icon: "graduation-cap" }, u.role) : null,
            u.plan ? h(Badge, { tone: "neutral" }, u.plan) : null,
            u.synced === false ? h(Badge, { tone: "developing", icon: "cloud-off" }, "This device only") : u.synced ? h(Badge, { tone: "mastered", icon: "cloud" }, "Synced") : null)),
        props.onEdit ? h(IconButton, { icon: "pencil", label: "Edit profile", variant: "secondary", onClick: props.onEdit }) : null),
      u.details && u.details.length ? h("dl", { className: "sp-profile__details" },
        u.details.map(function (d) { return h("div", { key: d[0] }, h("dt", null, d[0]), h("dd", null, d[1])); })) : null,
      u.stats && u.stats.length ? h("div", { className: "sp-profile__stats" },
        u.stats.map(function (st) { return h("div", { key: st[1] }, h("strong", { className: "sp-display" }, typeof st[0] === "number" ? h(CountUp, { value: st[0] }) : st[0]), h("span", null, st[1])); })) : null);
  }

  /* ---------- Footer ---------- */
  function Footer(props) {
    var author = props.author || "rishicreates26";
    return h("footer", { className: cx("sp-footer", props.className) },
      h("span", { className: "sp-footer__trail", "aria-hidden": true }),
      h("span", { className: "sp-footer__plane", "aria-hidden": true }, h(Illustration, { name: "plane", size: 44, className: "sp-footer__art" })),
      h("div", { className: "sp-footer__love" },
        h("span", null, "Created with"),
        h(Illustration, { name: "heart", size: 30, animated: true, label: "love" }),
        h("span", null, "by"),
        h("a", { href: props.authorHref || "#", className: "sp-footer__author sp-focus" }, author)),
      props.links && props.links.length ? h("nav", { className: "sp-footer__links", "aria-label": "Footer" },
        props.links.map(function (l) { return h("a", { key: l.label, href: l.href || "#", className: "sp-focus" }, l.label); })) : null,
      h("p", { className: "sp-footer__small" }, props.note || ("© " + (props.year || new Date().getFullYear()) + " StudyPilot")));
  }

  /* ---------- MinutesPicker ---------- */
  function planDays(minutes) { return Math.max(10, Math.min(60, Math.round(900 / (minutes || 1)))); }
  function MinutesPicker(props) {
    var opts = props.options || [15, 30, 45, 60];
    var min = props.min || 10, max = props.max || 120;
    var s = React.useState(props.defaultValue || 30);
    var v = props.value !== undefined ? props.value : s[0];
    var id = useId();
    function set(n) { s[1](n); props.onChange && props.onChange(n); }
    var days = planDays(v), hours = Math.round(days * v / 60);
    return h("div", { className: cx("sp-minutes", props.className) },
      h("p", { className: "sp-minutes__value", "aria-live": "polite" }, v, h("span", null, " min a day")),
      h("div", { className: "sp-minutes__chips", role: "group", "aria-label": "Quick picks" },
        opts.map(function (o) { return h(Chip, { key: o, selected: o === v, onClick: function () { set(o); } }, o + " min"); })),
      h("label", { className: "sp-sr", htmlFor: id }, "Minutes a day"),
      h("input", { id: id, type: "range", min: min, max: max, step: 5, value: v, className: "sp-range", onChange: function (e) { set(+e.target.value); }, style: { "--p": ((v - min) / (max - min) * 100) + "%" } }),
      h("div", { className: "sp-minutes__scale", "aria-hidden": true }, h("span", null, min + "m"), h("span", null, max + "m")),
      props.showPlan === false ? null : h("div", { className: "sp-minutes__plan" },
        h(Icon, { name: "calendar-days", size: 18 }),
        h("span", null, "Your plan: ", h("strong", null, days + " days"), ", about " + hours + " hours in total")));
  }
  MinutesPicker.planDays = planDays;

  /* ---------- Confetti ---------- */
  var CONF_COLORS = ["art-sun", "art-lilac", "art-coral", "art-cobalt", "art-mint", "art-sky"];
  function Confetti(props) {
    var n = props.count || 28;
    if (props.active === false) return null;
    var pieces = [];
    for (var i = 0; i < n; i++) {
      var r1 = (Math.sin(i * 12.9898) * 43758.5453) % 1, r2 = (Math.sin(i * 78.233) * 12543.123) % 1, r3 = (Math.sin(i * 39.425) * 9631.77) % 1;
      r1 = Math.abs(r1); r2 = Math.abs(r2); r3 = Math.abs(r3);
      var shape = ["disc", "pill", "burst", "square"][i % 4];
      var col = "var(--" + CONF_COLORS[i % CONF_COLORS.length] + ")";
      var style = { left: (r1 * 100).toFixed(1) + "%", "--dx": ((r2 - 0.5) * 120).toFixed(0) + "px", "--rot": (r3 * 720 - 360).toFixed(0) + "deg",
        animationDelay: (r2 * (props.spread || 1.6)).toFixed(2) + "s", animationDuration: (2.6 + r3 * 1.8).toFixed(2) + "s" };
      var inner = shape === "burst"
        ? h("svg", { viewBox: "0 0 100 100", width: 18, height: 18 }, h("path", { d: BURST, fill: col, stroke: "var(--art-line)", strokeWidth: 6, strokeLinejoin: "round" }))
        : h("span", { className: "sp-confetti__shape sp-confetti__shape--" + shape, style: { background: col } });
      pieces.push(h("span", { key: i, className: "sp-confetti__p", style: style }, inner));
    }
    return h("div", { className: cx("sp-confetti", props.loop && "sp-confetti--loop", props.className), "aria-hidden": true }, pieces);
  }

  /* ---------- NotificationItem ---------- */
  function NotificationItem(props) {
    var Tag = props.href ? "a" : props.onClick ? "button" : "div";
    var p = { className: cx("sp-notif", props.unread && "sp-notif--unread", (props.href || props.onClick) && "sp-notif--action", props.className) };
    if (props.href) p.href = props.href; if (props.onClick) { p.onClick = props.onClick; p.type = "button"; }
    return h(Tag, p,
      props.illustration ? h(Illustration, { name: props.illustration, size: 44, background: false }) : h(Starburst, { tone: props.tone || "primary", icon: props.icon || "bell", size: 44 }),
      h("span", { className: "sp-notif__main" },
        h("span", { className: "sp-notif__title" }, props.unread ? h("span", { className: "sp-sr" }, "Unread: ") : null, props.title),
        props.body ? h("span", { className: "sp-notif__body" }, props.body) : null,
        props.time ? h("span", { className: "sp-notif__time" }, props.time) : null),
      props.unread ? h("span", { className: "sp-notif__dot", "aria-hidden": true }) : null,
      props.action || null);
  }

  /* ---------- LanguageSwitcher ---------- */
  var LANGS = [{ code: "en", label: "English", short: "EN" }, { code: "hi", label: "हिन्दी", short: "हि" }, { code: "or", label: "ଓଡ଼ିଆ", short: "ଓ" }];
  function LanguageSwitcher(props) {
    var langs = props.languages || LANGS;
    var key = props.storageKey === undefined ? "studypilot-lang" : props.storageKey;
    var init = props.defaultValue;
    if (!init && key) { try { init = window.localStorage.getItem(key); } catch (e) {} }
    var s = React.useState(init || "en");
    var v = props.value !== undefined ? props.value : s[0];
    React.useEffect(function () { if (props.apply !== false) document.documentElement.setAttribute("lang", v); }, [v]);
    function pick(c) {
      s[1](c);
      if (key) { try { window.localStorage.setItem(key, c); } catch (e) {} }
      props.onChange && props.onChange(c);
    }
    return h("div", { className: cx("sp-seg", "sp-lang", props.fullWidth && "sp-seg--full", props.className), role: "radiogroup", "aria-label": props.label || "Language" },
      h(Icon, { name: "languages", size: 16, className: "sp-lang__icon" }),
      langs.map(function (l) {
        return h("button", { key: l.code, type: "button", role: "radio", lang: l.code, "aria-checked": v === l.code, "aria-pressed": v === l.code, onClick: function () { pick(l.code); } }, props.compact ? l.short : l.label);
      }));
  }

  /* ---------- InstallPrompt ---------- */
  function InstallPrompt(props) {
    var ios = props.platform === "ios";
    return h("section", { className: cx("sp-install", props.className), "aria-labelledby": "sp-install-t" },
      props.onDismiss ? h(IconButton, { icon: "x", label: "Not now", size: "sm", className: "sp-install__close", onClick: props.onDismiss }) : null,
      h("div", { className: "sp-install__art" }, h(Illustration, { name: "phone", size: 96, animated: true })),
      h("div", { className: "sp-install__body" },
        h("h2", { className: "sp-install__title", id: "sp-install-t" }, props.title || "Add StudyPilot to your home screen"),
        h("p", { className: "sp-install__desc" }, props.description || "Open it full screen like an app, one tap from your home screen."),
        ios ? h("ol", { className: "sp-install__steps" },
          h("li", null, "Tap ", h("span", { className: "sp-install__key" }, h(Icon, { name: "share", size: 14 }), "Share"), " in Safari"),
          h("li", null, "Choose ", h("span", { className: "sp-install__key" }, h(Icon, { name: "square-plus", size: 14 }), "Add to Home Screen")))
          : h("div", { className: "sp-install__actions" },
            h(Button, { icon: "download", onClick: props.onInstall }, props.installLabel || "Install app"),
            props.onDismiss ? h(Button, { variant: "ghost", onClick: props.onDismiss }, "Not now") : null)));
  }

  /* ---------- Website components ---------- */
  function WebNav(props) {
    var links = props.links || [];
    var s = React.useState(false);
    return h("header", { className: cx("sp-wnav", props.className) },
      h("div", { className: "sp-wnav__in" },
        h(Logo, { size: "md", href: props.homeHref || "#" }),
        h("nav", { className: "sp-wnav__links", "aria-label": "Main" },
          links.map(function (l) { return h("a", { key: l.label, href: l.href || "#", className: "sp-focus", "aria-current": l.current ? "page" : undefined }, l.label); })),
        h("div", { className: "sp-wnav__actions" },
          props.themeSwitcher !== false ? h(ThemeSwitcher, { compact: true, storageKey: props.storageKey, apply: props.applyTheme, defaultValue: props.theme }) : null,
          props.actions || null,
          h(IconButton, { icon: s[0] ? "x" : "menu", label: s[0] ? "Close menu" : "Open menu", className: "sp-wnav__menu", "aria-expanded": s[0], onClick: function () { s[1](!s[0]); } }))),
      s[0] ? h("nav", { className: "sp-wnav__drawer", "aria-label": "Main" },
        links.map(function (l) { return h("a", { key: l.label, href: l.href || "#", className: "sp-focus" }, l.label); }),
        props.drawerActions || null) : null);
  }
  function WebHero(props) {
    return h("section", { className: cx("sp-whero", props.className) },
      h("div", { className: "sp-whero__text" },
        props.eyebrow ? h("p", { className: "sp-whero__eyebrow" }, props.eyebrow) : null,
        h("h1", { className: "sp-whero__title" }, props.title),
        props.description ? h("p", { className: "sp-whero__desc" }, props.description) : null,
        props.actions ? h("div", { className: "sp-whero__actions" }, props.actions) : null,
        props.note ? h("p", { className: "sp-whero__note" }, props.note) : null),
      h("div", { className: "sp-whero__art" }, props.art || h(Scene, { name: props.scene || "home", label: props.sceneLabel })));
  }
  function FeatureGrid(props) {
    return h("div", { className: cx("sp-features", props.className) },
      (props.features || []).map(function (f, i) {
        return h("article", { key: f.title, className: "sp-feature sp-enter", style: { "--i": i } },
          h("span", { className: "sp-feature__art sp-feature__art--" + (f.tone || ["sage", "lilac", "sky", "sun", "coral", "sage"][i % 6]) }, h(Illustration, { name: f.illustration, size: 88, background: false })),
          h("h3", { className: "sp-feature__title" }, f.title),
          h("p", { className: "sp-feature__body" }, f.body));
      }));
  }
  function WebSteps(props) {
    var steps = props.steps || [];
    return h("ol", { className: cx("sp-wsteps", props.className), style: { "--n": steps.length } },
      steps.map(function (st, i) {
        return h("li", { key: st.title, className: "sp-wstep" },
          h("span", { className: "sp-wstep__node", "aria-hidden": true }, i + 1),
          h("h3", { className: "sp-wstep__title" }, st.title),
          h("p", { className: "sp-wstep__body" }, st.body));
      }));
  }
  function CtaBand(props) {
    return h("section", { className: cx("sp-cta", props.className) },
      h("div", { className: "sp-cta__art" }, h(Illustration, { name: props.illustration || "plane", size: 140, animated: true, float: true })),
      h("div", { className: "sp-cta__text" },
        h("h2", { className: "sp-cta__title" }, props.title),
        props.description ? h("p", { className: "sp-cta__desc" }, props.description) : null),
      props.actions ? h("div", { className: "sp-cta__actions" }, props.actions) : null);
  }
  function WebFooter(props) {
    return h("div", { className: cx("sp-wfoot", props.className) },
      h("div", { className: "sp-wfoot__in" },
        h("div", { className: "sp-wfoot__brand" }, h(Logo, { size: "md" }),
          h("p", null, props.tagline || "Turn a goal into a day-by-day plan you'll actually finish."),
          props.brandExtra || null),
        (props.columns || []).map(function (c) {
          return h("nav", { key: c.title, className: "sp-wfoot__col", "aria-label": c.title },
            h("h3", null, c.title), c.links.map(function (l) { return h("a", { key: l.label, href: l.href || "#", className: "sp-focus" }, l.label); }));
        })),
      h(Footer, { author: props.author, authorHref: props.authorHref, note: props.note, className: "sp-wfoot__love" }));
  }
  function WebAuthLayout(props) {
    return h("div", { className: cx("sp-wauth", props.className) },
      h("div", { className: "sp-wauth__form" },
        h("div", { className: "sp-wauth__top" }, h(Logo, { size: "md", href: props.homeHref || "#" }), props.topRight || null),
        h("div", { className: "sp-wauth__body" },
          h("h1", { className: "sp-wauth__title" }, props.title),
          props.description ? h("p", { className: "sp-wauth__desc" }, props.description) : null,
          props.children),
        props.footer || null),
      h("aside", { className: "sp-wauth__art sp-grid" },
        h("div", { className: "sp-wauth__scene" }, h(Scene, { name: props.scene || "signin" })),
        props.quote ? h("figure", { className: "sp-wauth__quote" }, h("blockquote", null, props.quote), props.quoteBy ? h("figcaption", null, props.quoteBy) : null) : null));
  }

  /* ---------- Desktop app (signed-in, ≥1024px) ---------- */
  function DesktopShell(props) {
    var s = React.useState(!!props.defaultFocus);
    var focus = props.focus !== undefined ? props.focus : s[0];
    var ctx = { focus: focus, setFocus: function (v) { s[1](v); props.onFocusChange && props.onFocusChange(v); } };
    var kids = typeof props.children === "function" ? props.children(ctx) : props.children;
    return h("div", { className: cx("sp-desk", focus && "sp-desk--focus", !props.rail && "sp-desk--norail", props.className), style: { height: props.height } },
      h("aside", { className: "sp-desk__side", "aria-label": "Sidebar", "aria-hidden": focus || undefined }, props.sidebar),
      h("main", { className: "sp-desk__main", id: "main-content" }, kids),
      props.rail ? h("aside", { className: "sp-desk__rail", "aria-label": props.railLabel || "Notes and suggestions", "aria-hidden": focus || undefined }, typeof props.rail === "function" ? props.rail(ctx) : props.rail) : null);
  }
  var SIDE_NAV = [
    { id: "today", label: "Today", icon: "house" }, { id: "roadmap", label: "Roadmap", icon: "map" },
    { id: "review", label: "Review", icon: "layers", count: 7 }, { id: "library", label: "Library", icon: "library" },
    { id: "notifications", label: "Notifications", icon: "bell", count: 2 }];
  function SideNav(props) {
    var items = props.items || SIDE_NAV;
    var user = props.user || {};
    return h("div", { className: cx("sp-sidenav", props.className) },
      h("div", { className: "sp-sidenav__top" }, h(Logo, { size: "sm", href: props.homeHref || "#" })),
      h("nav", { className: "sp-sidenav__nav", "aria-label": "Main" },
        items.map(function (it) {
          return h("a", { key: it.id, href: it.href || "#", className: "sp-sidenav__item sp-focus", "aria-current": it.id === props.active ? "page" : undefined, onClick: props.onNavigate ? function (e) { e.preventDefault(); props.onNavigate(it.id); } : undefined },
            h(Icon, { name: it.icon, size: 18 }), h("span", null, it.label), it.count ? h("span", { className: "sp-sidenav__count" }, it.count) : null);
        })),
      props.outline ? h("div", { className: "sp-sidenav__section" }, props.outlineTitle ? h("p", { className: "sp-sidenav__label" }, props.outlineTitle) : null, props.outline) : null,
      h("div", { className: "sp-sidenav__foot" },
        props.footer || null,
        user.name ? h("a", { href: user.href || "#", className: "sp-sidenav__user sp-focus" },
          h(Avatar, { name: user.name, illustration: user.avatar, size: 36 }),
          h("span", { style: { minWidth: 0 } }, h("strong", null, user.name), user.meta ? h("small", null, user.meta) : null),
          h(Icon, { name: "settings", size: 16 })) : null));
  }
  function LessonOutline(props) {
    return h("ol", { className: cx("sp-outline", props.className) },
      (props.items || []).map(function (it, i) {
        var st = it.status || (it.id === props.active ? "active" : "upcoming");
        return h("li", { key: it.id || i, "data-status": st },
          h("a", { href: it.href || "#" + (it.id || ""), className: "sp-focus", "aria-current": st === "active" ? "true" : undefined, onClick: props.onSelect ? function (e) { e.preventDefault(); props.onSelect(it.id); } : undefined },
            h("span", { className: "sp-outline__dot", "aria-hidden": true }, st === "done" ? h(Icon, { name: "check", size: 12, strokeWidth: 3 }) : null),
            h("span", null, it.label)));
      }));
  }
  function ReaderToolbar(props) {
    var fs = props.fontSize || "md";
    return h("div", { className: cx("sp-rtool", props.className) },
      h("div", { className: "sp-rtool__left" },
        props.onToggleSidebar ? h(IconButton, { icon: "panel-left", label: "Toggle sidebar", onClick: props.onToggleSidebar }) : null,
        props.crumbs ? h("nav", { className: "sp-crumbs", "aria-label": "Breadcrumb" },
          props.crumbs.map(function (c, i) { return h(Fragment, { key: i }, i ? h(Icon, { name: "chevron-right", size: 14 }) : null, i === props.crumbs.length - 1 ? h("span", { "aria-current": "page" }, c) : h("a", { href: "#", className: "sp-focus" }, c)); })) : null),
      h("div", { className: "sp-rtool__right" },
        props.depth ? h(SegmentedControl, { label: "Lesson depth", options: ["Simpler", "Standard", "Deep dive"], value: props.depth, onChange: props.onDepthChange }) : null,
        props.time ? h(FocusPill, { time: props.time, paused: props.paused }) : null,
        props.onFontSize ? h("div", { className: "sp-seg", role: "group", "aria-label": "Text size" },
          ["sm", "md", "lg"].map(function (z) { return h("button", { key: z, type: "button", "aria-pressed": fs === z, onClick: function () { props.onFontSize(z); }, "aria-label": { sm: "Smaller text", md: "Normal text", lg: "Larger text" }[z], style: { fontSize: { sm: 12, md: 14, lg: 17 }[z] } }, "A"); })) : null,
        props.onBookmark ? h(IconButton, { icon: "bookmark", label: props.bookmarked ? "Remove bookmark" : "Bookmark", variant: props.bookmarked ? "primary" : "ghost", onClick: props.onBookmark }) : null,
        props.onFocus ? h(Button, { variant: props.focus ? "primary" : "secondary", size: "sm", icon: props.focus ? "minimize-2" : "maximize-2", onClick: props.onFocus }, props.focus ? "Exit focus" : "Focus mode") : null));
  }
  function KeyTerms(props) {
    return h("section", { className: cx("sp-terms", props.className), "aria-label": props.title || "Key terms" },
      h("h3", { className: "sp-terms__title" }, h(Icon, { name: "book-marked", size: 18 }), props.title || "Key terms"),
      h("dl", null, (props.terms || []).map(function (t) { return h("div", { key: t[0] }, h("dt", null, t[0]), h("dd", null, t[1])); })));
  }
  function CommentThread(props) {
    var s = React.useState("");
    var list = props.comments || [];
    return h("section", { className: cx("sp-comments", props.className), "aria-label": props.title || "Comments" },
      props.hideTitle ? null : h("h3", { className: "sp-rail__title" }, props.title || "Comments", h("span", { className: "sp-sidenav__count" }, list.length)),
      h("ol", { className: "sp-comments__list" }, list.map(function (c, i) {
        return h("li", { key: i, className: cx("sp-comment", c.mentor && "sp-comment--mentor") },
          h(Avatar, { name: c.name, illustration: c.avatar, size: 32, tone: c.mentor ? "sun" : "lilac" }),
          h("div", { className: "sp-comment__body" },
            h("p", { className: "sp-comment__head" }, h("strong", null, c.name), c.mentor ? h(Badge, { tone: "primary" }, "Mentor") : null, h("span", null, c.time)),
            c.quote ? h("blockquote", { className: "sp-comment__quote" }, c.quote) : null,
            h("p", { className: "sp-comment__text" }, c.text),
            h("div", { className: "sp-comment__actions" },
              h("button", { type: "button", className: "sp-focus" }, h(Icon, { name: "thumbs-up", size: 14 }), c.likes ? c.likes : "Helpful"),
              h("button", { type: "button", className: "sp-focus" }, h(Icon, { name: "reply", size: 14 }), "Reply"))));
      })),
      h("form", { className: "sp-comments__compose", onSubmit: function (e) { e.preventDefault(); if (s[0].trim() && props.onSubmit) props.onSubmit(s[0]); s[1](""); } },
        h("label", { className: "sp-sr", htmlFor: "sp-cmt" }, "Add a comment"),
        h("textarea", { id: "sp-cmt", rows: 2, value: s[0], placeholder: props.placeholder || "Ask a question or add a note about this section…", onChange: function (e) { s[1](e.target.value); } }),
        h("div", { className: "sp-comments__row" },
          h("span", { className: "sp-field__hint" }, props.hint || "Select text in the lesson to quote it"),
          h(Button, { size: "sm", icon: "send", type: "submit", disabled: !s[0].trim() }, "Post"))));
  }
  function SuggestionList(props) {
    return h("section", { className: cx("sp-suggest", props.className), "aria-label": props.title || "Suggestions" },
      props.hideTitle ? null : h("h3", { className: "sp-rail__title" }, h(Icon, { name: "sparkles", size: 16 }), props.title || "Suggested for you"),
      h("ul", null, (props.items || []).map(function (it, i) {
        return h("li", { key: i },
          h("a", { href: it.href || "#", className: "sp-suggest__item sp-focus", onClick: it.onClick },
            h(Illustration, { name: it.illustration || "book", size: 40, background: false }),
            h("span", { className: "sp-suggest__text" }, h("span", { className: "sp-suggest__kind" }, it.kind), h("strong", null, it.title), it.reason ? h("small", null, it.reason) : null),
            h(Icon, { name: "chevron-right", size: 16 })));
      })));
  }

  /* ---------- Overlays ---------- */
  function Sheet(props) {
    React.useEffect(function () {
      if (!props.open || !props.onClose) return;
      var f = function (e) { if (e.key === "Escape") props.onClose(); };
      document.addEventListener("keydown", f); return function () { document.removeEventListener("keydown", f); };
    }, [props.open]);
    var id = useId();
    if (props.open === false) return null;
    var sheet = h("div", { className: cx("sp-sheet", props.className), role: "dialog", "aria-modal": props.inline ? undefined : true, "aria-labelledby": id + "-t" },
      h("span", { className: "sp-sheet__grab", "aria-hidden": true }),
      h("div", { className: "sp-sheet__head" }, h("h2", { className: "sp-sheet__title", id: id + "-t" }, props.title),
        props.onClose ? h(IconButton, { icon: "x", label: "Close", onClick: props.onClose }) : null),
      props.children,
      props.footer ? h("div", { className: "sp-sheet__foot" }, props.footer) : null);
    if (props.inline) return sheet;
    return h("div", { style: { position: "fixed", inset: 0, display: "flex", flexDirection: "column", justifyContent: "flex-end", zIndex: 50 } },
      h("div", { className: "sp-scrim", onClick: props.onClose }), sheet);
  }

  /* ---------- Navigation ---------- */
  var NAV = [
    { id: "today", label: "Today", icon: "house" }, { id: "roadmap", label: "Roadmap", icon: "map" },
    { id: "review", label: "Review", icon: "layers" }, { id: "vault", label: "Vault", icon: "library" }];
  function MobileNav(props) {
    var items = props.items || NAV;
    var s = React.useState(props.defaultActive || items[0].id);
    var active = props.active !== undefined ? props.active : s[0];
    return h("nav", { className: cx("sp-nav", props.className), "aria-label": "Main" },
      items.map(function (it) {
        var cur = it.id === active;
        var a = { key: it.id, className: "sp-nav__item", "aria-current": cur ? "page" : undefined };
        if (it.href) a.href = it.href; else { a.type = "button"; }
        a.onClick = function (e) { s[1](it.id); props.onChange && props.onChange(it.id, e); };
        return h(it.href ? "a" : "button", a, h("span", { className: "sp-nav__pill" }, h(Icon, { name: it.icon, size: 20 })), it.label);
      }));
  }
  function TopBar(props) {
    return h("header", { className: cx("sp-topbar", props.className) },
      props.onBack ? h(IconButton, { icon: "chevron-left", label: props.backLabel || "Back", onClick: props.onBack }) : null,
      props.leading || null,
      props.title ? h("h1", { className: "sp-topbar__title" }, props.title) : h("span", { style: { flex: 1 } }),
      props.actions ? h("div", { className: "sp-topbar__actions" }, props.actions) : null);
  }
  function AppHeader(props) {
    var links = props.links || [];
    return h("header", { className: cx("sp-header", props.className) },
      h(Logo, { size: "sm", href: props.homeHref || "#" }),
      h("nav", { className: "sp-header__links", "aria-label": "Main" },
        links.map(function (l) { return h("a", { key: l.label, href: l.href || "#", className: "sp-focus", "aria-current": l.current ? "page" : undefined }, l.label); })),
      props.actions || null);
  }
  function FocusPill(props) {
    var paused = !!props.paused;
    return h("span", { className: cx("sp-focus-pill", props.className), "data-paused": paused ? "true" : undefined, role: "timer", "aria-label": (paused ? "Paused at " : "Reading for ") + props.time },
      h("span", { className: "sp-focus-pill__dot", "aria-hidden": true }), props.time,
      paused ? h("span", { className: "sp-focus-pill__state" }, "Paused") : null);
  }

  /* ---------- Learning ---------- */
  function TopicRow(props) {
    return h("div", { className: cx("sp-row", props.className) },
      props.illustration ? h(Illustration, { name: props.illustration, size: 48, animated: props.animated, background: false }) : props.icon ? h(Starburst, { tone: props.tone || "primary", icon: props.icon, size: 44 }) : null,
      h("div", { className: "sp-row__main" },
        h("h3", { className: "sp-row__title" }, props.title),
        props.meta ? h("p", { className: "sp-row__meta" }, props.meta) : null),
      props.badge || null,
      props.action || null);
  }
  function Roadmap(props) {
    var day = 0;
    return h("div", { className: cx("sp-road", props.className) },
      (props.modules || []).map(function (m, mi) {
        return h("section", { key: mi, "aria-label": m.title },
          h("h3", { className: "sp-road__module" }, m.title, h("small", null, "Module " + (mi + 1))),
          h("ol", null, (m.topics || []).map(function (t) {
            day++;
            var st = t.status || "upcoming";
            return h("li", { key: day, "data-status": st },
              h("span", { className: "sp-node sp-node--" + st, "aria-hidden": true }, st === "completed" ? h(Icon, { name: "check", size: 16, strokeWidth: 2.5 }) : day),
              h("div", { className: "sp-road__body" },
                h("p", { className: "sp-road__title" }, h("span", { className: "sp-sr" }, "Day " + day + ", " + (st === "completed" ? "completed" : st === "active" ? "in progress" : "upcoming") + ": "), t.title),
                h("div", { className: "sp-road__meta" }, h("span", null, "Day " + day), t.minutes ? h("span", null, "· " + t.minutes + " min") : null,
                  st === "completed" && t.score != null ? h(MasteryBadge, { score: t.score }) : null),
                st === "active" && t.action ? h("div", { className: "sp-road__card" }, t.action) : null));
          })));
      }));
  }
  function Flashcard(props) {
    var s = React.useState(!!props.defaultFlipped);
    var flipped = props.flipped !== undefined ? props.flipped : s[0];
    function flip() { s[1](!flipped); props.onFlip && props.onFlip(!flipped); }
    return h("button", { type: "button", className: cx("sp-flash", props.className), "aria-pressed": flipped, "aria-label": flipped ? "Answer: " + props.back + ". Flip back" : "Prompt: " + props.front + ". Flip to see the answer", onClick: flip },
      h("span", { className: "sp-flash__inner" },
        h("span", { className: "sp-flash__face", "aria-hidden": true }, h("span", { className: "sp-flash__kicker" }, props.deck || "Tap or press Space to flip"), h("span", { className: "sp-flash__front" }, props.front)),
        h("span", { className: "sp-flash__face sp-flash__face--back", "aria-hidden": true }, h("span", { className: "sp-flash__kicker" }, "Answer"), h("span", { className: "sp-flash__back" }, props.back))));
  }
  function nextIntervals(days) {
    var d = days || 1;
    return { again: "< 1 hr", hard: Math.max(1, Math.round(d * 1.2)) + "d", good: Math.max(2, Math.round(d * 2.2)) + "d", easy: Math.max(4, Math.round(d * 3.5)) + "d" };
  }
  function RatingDock(props) {
    var iv = nextIntervals(props.interval);
    return h("div", { className: cx("sp-dock", props.className), role: "group", "aria-label": "Rate your recall" },
      [["again", "Again"], ["hard", "Hard"], ["good", "Good"], ["easy", "Easy"]].map(function (r) {
        return h("button", { key: r[0], type: "button", className: "sp-rate sp-rate--" + r[0], onClick: function () { props.onRate && props.onRate(r[0]); } },
          r[1], h("small", null, iv[r[0]]));
      }));
  }
  RatingDock.intervals = nextIntervals;
  function CodeBlock(props) {
    var s = React.useState(false);
    function copy() {
      try { navigator.clipboard && navigator.clipboard.writeText(props.code); } catch (e) {}
      s[1](true); setTimeout(function () { s[1](false); }, 1500);
    }
    return h("figure", { className: cx("sp-code", props.className), style: { margin: 0 } },
      h("figcaption", { className: "sp-code__bar" }, props.language || "code",
        h("button", { type: "button", className: "sp-code__copy sp-focus", onClick: copy }, h(Icon, { name: s[0] ? "check" : "copy", size: 14 }), s[0] ? "Copied" : "Copy")),
      h("pre", null, h("code", null, props.code)));
  }
  function PortalFrame(props) {
    return h("div", { className: cx("sp-portal", props.framed !== false && "sp-portal--framed", props.className), style: { height: props.height } }, props.children);
  }

  window.StudyPilot = {
    Button: Button, IconButton: IconButton, Icon: Icon, Illustration: Illustration, Scene: Scene, CountUp: CountUp, Logo: Logo, LogoMark: LogoMark, Panel: Panel, Card: Card,
    Badge: Badge, MasteryBadge: MasteryBadge, Chip: Chip, PersonaTag: PersonaTag, Starburst: Starburst, StatCard: StatCard,
    Input: Input, SegmentedControl: SegmentedControl, OptionCard: OptionCard, Dropzone: Dropzone,
    ProgressBar: ProgressBar, ProgressRing: ProgressRing, StepProgress: StepProgress,
    NoticeBanner: NoticeBanner, EmptyState: EmptyState, Skeleton: Skeleton, Callout: Callout, SourceCard: SourceCard, Sheet: Sheet,
    MobileNav: MobileNav, TopBar: TopBar, AppHeader: AppHeader, FocusPill: FocusPill,
    TopicRow: TopicRow, Roadmap: Roadmap, Flashcard: Flashcard, RatingDock: RatingDock, CodeBlock: CodeBlock, PortalFrame: PortalFrame, ThemeSwitcher: ThemeSwitcher, Switch: Switch, Avatar: Avatar, PasswordInput: PasswordInput, SaveBar: SaveBar, Toast: Toast, ProfileCard: ProfileCard, Footer: Footer, MinutesPicker: MinutesPicker, Confetti: Confetti, NotificationItem: NotificationItem, LanguageSwitcher: LanguageSwitcher, InstallPrompt: InstallPrompt, WebNav: WebNav, WebHero: WebHero, FeatureGrid: FeatureGrid, WebSteps: WebSteps, CtaBand: CtaBand, WebFooter: WebFooter, WebAuthLayout: WebAuthLayout, DesktopShell: DesktopShell, SideNav: SideNav, LessonOutline: LessonOutline, ReaderToolbar: ReaderToolbar, KeyTerms: KeyTerms, CommentThread: CommentThread, SuggestionList: SuggestionList, planDays: planDays, applyTheme: applyTheme,
    masteryBand: masteryBand, nextIntervals: nextIntervals
  };
})();
