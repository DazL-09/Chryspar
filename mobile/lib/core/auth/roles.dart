/// Single source of truth for back-office roles across the mobile app.
const Set<String> managerRoles = {'OWNER', 'MANAGER'};

bool isManagerRole(String? role) {
  return managerRoles.contains((role ?? '').toUpperCase());
}
