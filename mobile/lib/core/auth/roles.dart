const Set<String> managerRoles = {'OWNER', 'MANAGER'};

bool isManagerRole(String? role) {
  return managerRoles.contains((role ?? '').toUpperCase());
}
